import { Effect, Schema } from 'effect'
import type { H3Event } from 'h3'
import { and, arrayOverlaps, eq, inArray, isNull, ne, type SQL } from 'drizzle-orm'
import { db } from '../db'
import { client, project, release, ticket } from '../db/schema'
import { ValidationError } from './errors'
import { conflict, idParam, notFound, requireUserId } from '../utils/domain'
import { promiseEffect } from '../utils/effect'
import { normalizeTicketUrl } from '../../shared/ticket-url-match'

const Id = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
)

export function ticketId(event: H3Event) {
  return Effect.gen(function* () {
    return yield* validId(yield* idParam(event, 'id'))
  })
}

export function validId(id: string) {
  return Schema.decodeUnknownEffect(Id)(id).pipe(
    Effect.mapError(() => new ValidationError({ message: 'Invalid identifier' })),
  )
}

export function ownedRelease(event: H3Event, id: string) {
  return Effect.gen(function* () {
    const userId = yield* requireUserId(event)
    const validReleaseId = yield* validId(id)
    const [parent] = yield* promiseEffect('load owned release', () =>
      db
        .select({ id: release.id })
        .from(release)
        .innerJoin(project, eq(release.projectId, project.id))
        .innerJoin(client, eq(project.clientId, client.id))
        .where(
          and(
            eq(release.id, validReleaseId),
            eq(client.userId, userId),
            isNull(release.archivedAt),
            isNull(project.archivedAt),
            isNull(client.archivedAt),
          ),
        )
        .limit(1),
    )
    if (!parent) return yield* notFound('Release not found')
    return parent
  })
}

export function ownedTicket(event: H3Event, id: string) {
  return Effect.gen(function* () {
    const userId = yield* requireUserId(event)
    const validTicketId = yield* validId(id)
    const [record] = yield* promiseEffect('load owned ticket', () =>
      db
        .select({
          ticket,
          releaseName: release.name,
          projectId: project.id,
          projectName: project.name,
          clientId: client.id,
          clientName: client.name,
          releaseArchivedAt: release.archivedAt,
          projectArchivedAt: project.archivedAt,
          clientArchivedAt: client.archivedAt,
        })
        .from(ticket)
        .innerJoin(release, eq(ticket.releaseId, release.id))
        .innerJoin(project, eq(release.projectId, project.id))
        .innerJoin(client, eq(project.clientId, client.id))
        .where(and(eq(ticket.id, validTicketId), eq(client.userId, userId)))
        .limit(1),
    )
    if (!record) return yield* notFound('Ticket not found')
    return record
  })
}

export function visibleTicket(
  record: Effect.Success<ReturnType<typeof ownedTicket>>,
  archived: boolean,
) {
  if (
    !archived &&
    (record.clientArchivedAt ||
      record.projectArchivedAt ||
      record.releaseArchivedAt ||
      record.ticket.archivedAt)
  )
    return notFound('Ticket not found')
  return Effect.succeed(record)
}

/** Validates and canonicalises a ticket link (see shared/ticket-url-match.ts). */
export function ticketUrl(input: string) {
  return Effect.try({
    try: () => normalizeTicketUrl(input),
    catch: () => new ValidationError({ message: 'A valid http(s) URL is required' }),
  })
}

function userReleaseIds(userId: string) {
  return db
    .select({ id: release.id })
    .from(release)
    .where(
      inArray(
        release.projectId,
        db
          .select({ id: project.id })
          .from(project)
          .where(
            inArray(
              project.clientId,
              db.select({ id: client.id }).from(client).where(eq(client.userId, userId)),
            ),
          ),
      ),
    )
}

/** Another ticket of this user already using the link, archived tickets included. */
export function ticketUsingUrl(userId: string, url: string, exceptTicketId?: string) {
  return promiseEffect('check ticket link uniqueness', () =>
    db
      .select({ id: ticket.id, title: ticket.title })
      .from(ticket)
      .where(
        and(
          eq(ticket.externalUrl, url),
          exceptTicketId ? ne(ticket.id, exceptTicketId) : undefined,
          inArray(ticket.releaseId, userReleaseIds(userId)),
        ),
      )
      .limit(1),
  ).pipe(Effect.map(([record]) => record))
}

// shortcut: uniqueness is checked in the app, not by an index (ticket has no user_id),
// so two concurrent submits could both pass; add ticket.user_id + unique index if that matters.
/** Normalises an optional ticket link and rejects it when another ticket already uses it. */
export function uniqueTicketUrl(
  userId: string,
  input: string | null | undefined,
  exceptTicketId?: string,
) {
  return Effect.gen(function* () {
    if (!input) return null
    const url = yield* ticketUrl(input)
    const existing = yield* ticketUsingUrl(userId, url, exceptTicketId)
    if (existing) return yield* conflict(`This link is already used by ticket "${existing.title}"`)
    return url
  })
}

function otherProject(userId: string, projectId: string, where: SQL | undefined) {
  return promiseEffect('check project ticket-link settings', () =>
    db
      .select({ name: project.name })
      .from(project)
      .where(
        and(
          ne(project.id, projectId),
          where,
          // Only active projects take part in link matching, so only they hold a claim.
          isNull(project.archivedAt),
          inArray(
            project.clientId,
            db
              .select({ id: client.id })
              .from(client)
              .where(and(eq(client.userId, userId), isNull(client.archivedAt))),
          ),
        ),
      )
      .limit(1),
  ).pipe(Effect.map(([record]) => record))
}

/** Rejects project ticket-link settings that another active project of the user already claims. */
export function uniqueProjectLinkSettings(
  userId: string,
  projectId: string,
  settings: {
    jiraDomain: string | null
    ticketKeyPrefixes: readonly string[]
    githubRepository: string | null
  },
) {
  const others = (where: SQL | undefined) => otherProject(userId, projectId, where)
  return Effect.gen(function* () {
    if (settings.jiraDomain && settings.ticketKeyPrefixes.length) {
      const other = yield* others(
        and(
          eq(project.jiraDomain, settings.jiraDomain),
          arrayOverlaps(project.ticketKeyPrefixes, [...settings.ticketKeyPrefixes]),
        ),
      )
      if (other)
        return yield* conflict(`Project "${other.name}" already uses one of these Jira prefixes`)
    }
    if (settings.githubRepository) {
      const other = yield* others(eq(project.githubRepository, settings.githubRepository))
      if (other)
        return yield* conflict(`Project "${other.name}" already uses this GitHub repository`)
    }
  })
}
