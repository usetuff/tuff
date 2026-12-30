import { type RefObject, useEffect } from 'react'
import { markThreadsRead } from '../../data/threads.js'

/**
 * A thread open in front of somebody, in its room or from the list of
 * threads, is read as far as its last answer once its end is on the screen.
 * `last` is that
 * answer's moment, or null while there is none to read.
 */
export function useThreadReadHere(headId: string, last: string | null, end: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = end.current
    if (!last || !el) return
    let inView = false
    let done = false
    const settle = () => {
      if (done || !inView || document.visibilityState !== 'visible') return
      done = true
      markThreadsRead([{ id: headId, last_reply_at: last }])
    }
    const watch = new IntersectionObserver((seen) => {
      inView = seen[seen.length - 1]!.isIntersecting
      settle()
    })
    watch.observe(el)
    document.addEventListener('visibilitychange', settle)
    return () => {
      watch.disconnect()
      document.removeEventListener('visibilitychange', settle)
    }
  }, [headId, last, end])
}
