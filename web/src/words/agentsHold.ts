import { say } from '../data/words.js'

/** Every agent in the workspace stopped by one press — `ui/AgentsHold.tsx`. */
export const AGENTS_HOLD = say('agentsHold', 'AGENTS_HOLD', {
  /* The band over the workspace, for everybody. */
  stopped: 'Agents are stopped.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Turn agents on',
  /* Settings › AI Agents. */
  stopAll: 'Stop all agents',
  stopAllEllipsis: 'Stop all agents…',
  stopHint: 'Stops every agent in this workspace at once.',
  stoppedHead: 'Agents are stopped',
  stoppedHint: 'No agent works until you turn them back on.',
  /* The window, which says what the press does. */
  ask: 'Stop all agents?',
  going: 'Work going now is stopped. It doesn’t start again by itself.',
  nothingNew: 'Nothing new starts. Work given to agents waits until you turn them on.',
  schedules: 'Schedules wait. Runs missed meanwhile are skipped.',
  reading: 'Agents, MCP connections and API tokens can read, but can’t change anything.',
  deleted: 'Nothing is deleted.',
  stopping: 'Stopping…',
  couldntStop: 'Couldn’t stop agents. Try again.',
  couldntTurnOn: 'Couldn’t turn agents on. Try again.',
})
