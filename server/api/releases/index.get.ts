import { Effect } from 'effect'
import { and, count, eq, isNull, sql } from 'drizzle-orm'
import { compareReleases } from '../../../shared/release-order'
import { db } from '../../db'
import { client, project, release, ticket } from '../../db/schema'
import { includeArchived, requireUserId } from '../../utils/domain'
import { promiseEffect } from '../../utils/effect'
import { defineEffectHandler } from '../../utils/effect-handler'

export default defineEffectHandler((event) =>
  Effect.gen(function* () {
    const userId = yield* requireUserId(event)
    const archived = yield* includeArchived(event)
    const releases = yield* promiseEffect('list releases', () =>
      db
        .select({
          release,
          clientId: client.id,
          clientName: client.name,
          projectName: project.name,
          projectColor: project.color,
          projectJiraDomain: project.jiraDomain,
          projectTicketKeyPrefixes: project.ticketKeyPrefixes,
          projectGithubRepository: project.githubRepository,
          projectArchivedAt: project.archivedAt,
          ticketCount: count(ticket.id),
          doneTicketCount: count(sql`case when ${ticket.status} = 'Done' then ${ticket.id} end`),
        })
        .from(release)
        .innerJoin(project, eq(release.projectId, project.id))
        .innerJoin(client, eq(project.clientId, client.id))
        .leftJoin(
          ticket,
          and(
            eq(ticket.releaseId, release.id),
            isNull(client.archivedAt),
            isNull(project.archivedAt),
            isNull(release.archivedAt),
            isNull(ticket.archivedAt),
          ),
        )
        .where(
          and(
            eq(client.userId, userId),
            isNull(client.archivedAt),
            isNull(project.archivedAt),
            archived ? undefined : isNull(release.archivedAt),
          ),
        )
        .groupBy(
          release.id,
          project.name,
          project.color,
          project.jiraDomain,
          project.ticketKeyPrefixes,
          project.githubRepository,
          project.archivedAt,
          client.id,
          client.name,
        ),
    )
    return { releases: releases.toSorted((a, b) => compareReleases(a.release, b.release)) }
  }),
)
