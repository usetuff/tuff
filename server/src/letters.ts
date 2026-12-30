import { randomInt } from 'node:crypto'
import { v7 as uuidv7 } from 'uuid'
import { keyFor, mac } from './auth/keys.js'
import { asAuth, outsideRequest } from './db.js'
import { mailOn } from './mail.js'

/**
 * Letters owed, migration 562.
 *
 * A door that says the same to every address must take the same time too,
 * so it does not find out whether there is an account: it writes down what
 * was asked, answers, and the rest — the look-up, the account, the letter —
 * is done after. By this process at once, and by the worker when this one
 * stopped or the mail service did not take it.
 *
 * What is written down holds no secret. A link's token is made when the
 * letter is and kept as a hash, or worked out from the row's id
 * (`tokenOf`) where the request had to make its ticket.
 */
export type Kind = 'sign_up' | 'new_address' | 'invite'
export type Owed<T> = { id: string; about: T; ours: boolean }

/** The letter gone, or nothing left to send — or false, to be tried again. */
type Write = (owed: Owed<never>) => Promise<boolean>
const writers = new Map<Kind, Write>()
/** Who writes each kind; said by the file whose letter it is, as it loads. */
export function writes<T>(kind: Kind, write: (owed: Owed<T>) => Promise<boolean>): void {
  writers.set(kind, write as Write)
}

/** Tries in all, over some four and a half hours (`letter_wait`); the links are good for a day. */
export const MOST_TRIES = 6

/** A link's token from the row it is for: the row alone, without this server's key, does not give it. */
export const tokenOf = (prefix: string, id: string): string => `${prefix}_${mac(keyFor('letter-owed'), id, 'base64url')}`

/**
 * A letter is begun at some moment in the first second after the answer.
 * Begun at once, the work for a new address — an account and a workspace,
 * against a look-up — slowed the next request on this process by a
 * millisecond or two, and asking twice in a row told the two apart.
 */
export const LETTERS = { wait: 1000 }

/** Whether a row's links are the ones this process works out: a word under the same key, kept beside it, that gives none of them. */
const markOf = (id: string): string => mac(keyFor('letter-owed'), `whose:${id}`, 'base64url')

/** A link is not where this process looks for it, and its row was written under another secret. */
export class OtherSecret extends Error {
  constructor() {
    super('its link was made under another JWT_SECRET: the server and the worker must have the same one')
  }
}

const inHand = new Set<Promise<void>>()
/** Every letter this process is writing — before it stops, and for the tests. */
export async function lettersSettled(): Promise<void> {
  while (inHand.size > 0) await Promise.all(inHand)
}

/**
 * Written down, and begun once the answer is on its way. The caller waits
 * for the row and never for the letter.
 */
export async function owe(kind: Kind, about: Record<string, unknown>, id: string = uuidv7()): Promise<void> {
  await asAuth((tx) => tx`select auth_letter_owe(${id}, ${kind}, ${tx.json({ ...about, mark: markOf(id) } as never)})`)
  /* Outside the request: what it writes is the server's own doing, not the
     asker's session's (`db.ts`). */
  const work: Promise<void> = outsideRequest(async () => {
    await new Promise((r) => setTimeout(r, randomInt(LETTERS.wait + 1)))
    await attempt({ id, kind, about: { ...about, mark: markOf(id) }, tries: 1 })
  }).finally(() => inHand.delete(work))
  inHand.add(work)
}

type Row = { id: string; kind: Kind; about: { mark?: string }; tries: number }

async function attempt(row: Row): Promise<void> {
  try {
    /* Past the last: whoever was making it stopped before saying how it went. */
    let gone = false
    if (row.tries <= MOST_TRIES) {
      gone = (await writers.get(row.kind)?.({ id: row.id, about: row.about as never, ours: row.about.mark === markOf(row.id) })) === true
      if (!gone && row.tries < MOST_TRIES && (await mailOn())) {
        console.error(`[letters] ${row.kind} ${row.id} was not sent, try ${row.tries} of ${MOST_TRIES}: it will be tried again`)
        return
      }
    }
    if (!gone) console.error(`[letters] ${row.kind} ${row.id} was never sent, given up after ${Math.min(row.tries, MOST_TRIES)}`)
    await asAuth((tx) => tx`select auth_letter_done(${row.id})`)
  } catch (e) {
    /* A fault and not a refusal: the row stays, and the last try is the last. */
    console.error(`[letters] ${row.kind} ${row.id} failed, try ${row.tries} of ${MOST_TRIES}`, e)
    if (row.tries >= MOST_TRIES) await asAuth((tx) => tx`select auth_letter_done(${row.id})`).catch(() => undefined)
  }
}

/** The worker's: letters whose server stopped, or whose mail service did not take them. How many were tried.
    Taken one at a time: a row is this worker's for a few minutes from when
    it is taken, and twenty slow letters are longer than that. */
export async function lettersDue(most = 20): Promise<number> {
  for (let n = 0; n < most; n++) {
    const [row] = await asAuth((tx) => tx<Row[]>`select * from auth_letter_due()`)
    if (!row) return n
    await attempt(row)
  }
  return most
}
