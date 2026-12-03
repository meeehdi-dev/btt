import { Effect } from 'effect'
import { includeArchived } from '../../utils/domain'
import { defineEffectHandler } from '../../utils/effect-handler'
import { ownedTicket, ticketId, visibleTicket } from '../../domain/tickets'

export default defineEffectHandler((event) =>
  Effect.gen(function* () {
    const id = yield* ticketId(event)
    const record = yield* visibleTicket(
      yield* ownedTicket(event, id),
      yield* includeArchived(event),
    )
    return {
      ticket: record.ticket,
      hierarchy: {
        releaseName: record.releaseName,
        projectId: record.projectId,
        projectName: record.projectName,
        clientId: record.clientId,
        clientName: record.clientName,
        releaseArchivedAt: record.releaseArchivedAt,
        projectArchivedAt: record.projectArchivedAt,
        clientArchivedAt: record.clientArchivedAt,
      },
    }
  }),
)
