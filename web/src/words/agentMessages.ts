import { say } from '../data/words.js'

/** Writing to an agent while it works — `ui/agentMessages.tsx`. */
export const AGENT_MESSAGES = say('agentMessages', 'AGENT_MESSAGES', {
  /* The choice beside the send button, and the line under each. */
  now: 'Add to current work',
  nowHint: (name: string) => `${name} reads it between steps`,
  next: 'Next run',
  nextHint: (name: string) => `${name} reads it when this run ends`,
  restart: 'Restart',
  restartHint: 'Stops this run and starts again with your message',
  /* A task's comment, until somebody picks: it reaches no agent it does not name. */
  notSent: (name: string) => `Not sent to ${name}`,
  notSentHint: 'Just a comment. It doesn’t reach the agent unless you mention it.',
  /* What the pill is called, for a screen reader. */
  how: (name: string) => `How ${name} gets it`,
  /* The list over the field. */
  waitingFor: (name: string) => `Waiting for ${name}’s next run`,
  /* Over the field while the agent is paused: they go with the run Continue starts. */
  sentWhenContinues: 'Sent when it continues',
  edit: 'Edit',
  remove: 'Remove',
  couldntRemove: 'Couldn’t remove it. Try again.',
  /* The line under a message. */
  sent: (name: string) => `Sent to ${name}`,
  waits: (name: string) => `Waits for ${name}’s next run`,
  restarting: (name: string) => `${name} will restart with it`,
  got: (name: string) => `${name} got it`,
  removed: (name: string) => `Removed from ${name}’s queue`,
})
