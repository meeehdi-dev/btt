import { Effect } from 'effect'
import { queryOf, requireUserId, validation } from '../../utils/domain'
import { defineEffectHandler } from '../../utils/effect-handler'
import { ticketUrl, ticketUsingUrl, validId } from '../../domain/tickets'

/** Looks up the user's ticket already using a link, so forms can warn before submitting. */
export default defineEffectHandler((event) =>
  Effect.gen(function* () {
    const userId = yield* requireUserId(event)
    const { url, exceptTicketId } = yield* queryOf(event)
    if (typeof url !== 'string') return yield* validation('url is required')
    const normalized = yield* ticketUrl(url)
    const except = typeof exceptTicketId === 'string' ? yield* validId(exceptTicketId) : undefined
    const ticket = yield* ticketUsingUrl(userId, normalized, except)
    return { url: normalized, ticket: ticket ?? null }
  }),
)
