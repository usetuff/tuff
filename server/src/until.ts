import type { Tx } from './db.js'

/** Thrown in place of a statement there is no time left for. */
export class RanOut extends Error {}

/**
 * A transaction with until `end` (of `performance.now()`) to finish: the same
 * connection, and every statement sent through it is given what is left as
 * its `statement_timeout`, or not sent when nothing is.
 *
 * `lock_timeout` is a limit for each row waited for, and one
 * `statement_timeout` for the whole is a limit for each statement: a
 * transaction that waits a little at a time, row after row, is stopped by
 * neither. Set for the transaction alone (`true`), so the connection goes
 * back to the pool with what it had, committed or not.
 *
 * What is sent through it is sent when it is waited for, as any query is.
 * `.execute()` sends one with whatever the last was given.
 */
export function until(tx: Tx, end: number): Tx {
  return new Proxy(tx, {
    apply(target, self, args) {
      const made = Reflect.apply(target as unknown as (...a: unknown[]) => unknown, self, args) as Promise<unknown>
      /* `tx(rows, 'column')` makes a piece of a statement, not one. */
      if (!Array.isArray((args[0] as { raw?: unknown } | undefined)?.raw)) return made
      const send = made.then.bind(made) as Promise<unknown>['then']
      let sent = false
      const then: Promise<unknown>['then'] = (ok, no) => {
        if (!sent) {
          sent = true
          const left = Math.ceil(end - performance.now())
          if (left <= 0) return Promise.reject(new RanOut()).then(ok, no)
          /* Not waited for: it goes out ahead of the statement on the same
             connection, as `withActor`'s settings do. */
          void target`select set_config('statement_timeout', ${String(left)}, true)`.execute()
        }
        return send(ok, no)
      }
      return Object.assign(made, { then, catch: (no: (e: unknown) => unknown) => then(undefined, no) })
    },
  })
}

/** Whether something failed for want of time: `RanOut`, a statement stopped by its limit, or a lock not got by one. */
export const ranOut = (e: unknown): boolean =>
  e instanceof RanOut || ['57014', '55P03'].includes((e as { code?: string } | null)?.code ?? '')
