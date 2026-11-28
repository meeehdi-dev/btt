import { sql } from 'drizzle-orm'
import {
  createError,
  defineEventHandler,
  getRequestHeader,
  setResponseHeader,
  setResponseStatus,
} from 'h3'
import { db } from '../../db'

const internalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/

export default defineEventHandler(async (event) => {
  if (
    getRequestHeader(event, 'x-forwarded-for') !== undefined ||
    !internalHost.test(getRequestHeader(event, 'host') ?? '')
  )
    throw createError({ status: 404 })

  setResponseHeader(event, 'Cache-Control', 'no-store')
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 2000)
      }),
    ])
    return { status: 'ok' }
  } catch {
    setResponseStatus(event, 503)
    return { status: 'error' }
  } finally {
    clearTimeout(timer)
  }
})
