import { Effect } from 'effect'
import { db } from '../../db'
import { ticket } from '../../db/schema'
import { decodeBody } from '../../domain/decode'
import { TicketCreate } from '../../domain/schemas'
import { ownedRelease, uniqueTicketUrl } from '../../domain/tickets'
import { now, requireUserId } from '../../utils/domain'
import { promiseEffect } from '../../utils/effect'
import { defineEffectHandler } from '../../utils/effect-handler'
import { generateId } from '../../utils/id'

export default defineEffectHandler((event) =>
  Effect.gen(function* () {
    const userId = yield* requireUserId(event)
    const body = yield* decodeBody(event, TicketCreate)
    yield* ownedRelease(event, body.releaseId)
    const externalUrl = yield* uniqueTicketUrl(userId, body.externalUrl)

    const timestamp = now()
    const id = generateId()
    const [created] = yield* promiseEffect('create ticket', () =>
      db
        .insert(ticket)
        .values({
          id,
          releaseId: body.releaseId,
          title: body.title,
          description: body.description ?? '',
          status: body.status ?? 'Idea',
          priority: body.priority ?? null,
          externalUrl,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .returning(),
    )
    return created
  }),
)
