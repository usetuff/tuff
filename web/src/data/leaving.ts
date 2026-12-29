import { AGENT_HANDOVER_MOST, type AgentHandover, type PersonInWorkspace } from '@tracker/shared-schema'

/** How long the window waits for its answer before it says there is none yet and lets itself be shut. */
export const NO_ANSWER_MS = 15_000

/**
 * Who the window that disconnects an agent shows as taking its tasks, and
 * the request its button sends. One
 * answer for both, so the press never sends less than was on the screen.
 *
 * Somebody chosen stays chosen when the list of people goes on without them:
 * they left a moment ago, or were disconnected. The server refuses them and
 * says so. Dropped here, the window would have turned to *No one* under the
 * finger, and the tasks been left with nobody by a press that gave them away.
 */
export function leavingWith(
  work: AgentHandover | null | undefined,
  people: readonly PersonInWorkspace[],
  picked: PersonInWorkspace | null,
): { many: boolean; taker: PersonInWorkspace | null; init: { method: 'DELETE'; body?: string } } {
  /* More than one press gives: no choice is offered. One made before the
     number came is sent as it stands, and refused by the server with why —
     dropped, the press that gave them away would leave them with nobody. */
  const many = !picked && (work?.tasks ?? 0) > AGENT_HANDOVER_MOST
  const taker = picked && (people.find((p) => p.actor_id === picked.actor_id) ?? picked)
  return { many, taker, init: { method: 'DELETE', ...(taker ? { body: JSON.stringify({ hand_to: taker.actor_id }) } : {}) } }
}
