import { createServer } from 'node:http'

/**
 * Why nothing can listen on `::1` here, for a test's `skip`; false where it
 * can. A machine whose kernel has no IPv6 (a Claude cloud session's
 * ) or that has it turned off answers one of these two.
 * Any other refusal is no reason to skip: the test runs, and says it.
 */
export const noSix: string | false = await new Promise((done) => {
  const s = createServer()
  s.once('error', (e: NodeJS.ErrnoException) =>
    done(e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL' ? 'this machine has no IPv6 to listen on' : false),
  )
  s.listen(0, '::1', () => s.close(() => done(false)))
})
