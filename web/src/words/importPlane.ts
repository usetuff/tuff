import { one, say } from '../data/words.js'

/** Bringing work across from Plane — `ui/import/Plane.tsx`. */
export const IMPORT_PLANE = say('importPlane', 'IMPORT_PLANE', {
  hint: 'Each project comes with its work items and their numbers, states, labels, cycles, modules, comments and attachments.',
  key: 'Plane workspace and API key',
  where: 'Make a key in Plane → Profile settings → Personal access tokens. It’s used for this import only and deleted when it ends.',
  workspace: 'Plane workspace',
  apiKey: 'API key',
  next: 'Next',
  items: (n: number) => `${n} ${one(n) ? 'work item' : 'work items'}`,
})
