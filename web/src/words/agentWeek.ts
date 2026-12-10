import { one, say } from '../data/words.js'

/** What an agent did this week — `ui/AgentWeek.tsx`. Tasks are feminine. */
export const AGENT_WEEK = say('agentWeek', 'AGENT_WEEK', {
  thisWeek: 'This week',
  thisMonth: 'This month',
  week: 'Week',
  month: 'Month',
  /* Given to it in the period — "Assign" is "Attribuer" in the glossary. */
  took: 'Took',
  finished: 'Finished',
  open: 'Open now',
  questions: 'Questions',
  nAnswered: (n: number) => `${n} answered`,
  tokens: 'Tokens',
  noPrice: 'No price',
  latest: 'Latest',
  nothingThisWeek: 'Nothing this week.',
  nothingThisMonth: 'Nothing this month.',
  noTasks: 'No tasks.',
  showMore: 'Show more',
  /* On a question's row: how many it asked there. */
  nQuestions: (n: number) => `${n} question${one(n) ? '' : 's'}`,
  /* What a tile opens, for a screen reader: "Took: 4". */
  tile: (label: string, n: string) => `${label}: ${n}`,
})
