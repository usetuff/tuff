import { useCallback, useRef, useState } from 'react'
import type { Scale } from './timeline/scale.js'
import { keepHere } from '../../data/device.js'

/**
 * The timeline's scale and the way back to today.
 * Made once by the tasks screen, read by the drawing, and set from the View
 * panel beside it.
 */
export function useTimeline(projectId: string) {
  const key = `timeline-scale:${projectId}`
  /* Kept on the device, per project: how somebody likes to read one
     project's plan is not a thing a link should change. */
  const [scale, setScaleState] = useState<Scale>(() => {
    try {
      return localStorage.getItem(key) === 'months' ? 'months' : 'weeks'
    } catch {
      return 'weeks'
    }
  })
  const setScale = useCallback(
    (next: Scale) => {
      setScaleState(next)
      try {
        keepHere(key, next)
      } catch {
        /* Kept for this visit only. */
      }
    },
    [key],
  )
  /** Set by the drawing: brings today back to the middle. */
  const toToday = useRef<() => void>(() => {})
  return { scale, setScale, toToday }
}
export type Timeline = ReturnType<typeof useTimeline>
