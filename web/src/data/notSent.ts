import { useSyncExternalStore } from 'react'
import { MAX_FILE_BYTES } from '@tracker/shared-schema'

/**
 * A file that did not go up, said.
 *
 * A picture is drawn the moment it is put in, and one whose send failed was
 * taken out again without a word. The file is asked for its first byte: one
 * the browser cannot read is most often kept in iCloud and not on this
 * device, and trying again does not help until it is downloaded.
 */
export type Why = 'unreadable' | 'big' | 'failed'

/* A file a cloud is trying to fetch may answer late or never. */
const READ_MS = 3000

export async function whyNot(file: File): Promise<Why> {
  if (file.size > MAX_FILE_BYTES) return 'big'
  let timer: ReturnType<typeof setTimeout> | undefined
  const read = await Promise.race([
    file
      .slice(0, 1)
      .arrayBuffer()
      .then(
        () => true,
        () => false,
      ),
    new Promise<boolean>((done) => (timer = setTimeout(() => done(false), READ_MS))),
  ])
  clearTimeout(timer)
  return read ? 'failed' : 'unreadable'
}

export type NotSent = { key: number; name: string; why: Why }

let now: NotSent | null = null
let next = 0
const heard = new Set<() => void>()
const tell = () => {
  for (const f of heard) f()
}

/** Said at the foot of the screen; a newer one takes its place. */
export async function sayNotSent(file: File): Promise<void> {
  const why = await whyNot(file)
  now = { key: ++next, name: file.name, why }
  tell()
}

export function dropNotSent(key: number): void {
  if (now?.key !== key) return
  now = null
  tell()
}

export const useNotSent = (): NotSent | null =>
  useSyncExternalStore(
    (f) => {
      heard.add(f)
      return () => heard.delete(f)
    },
    () => now,
  )
