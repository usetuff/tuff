import { APP } from '../words/app.js'
import { solo } from './solo.js'
import { PLACES } from './words.js'

/** What the people's screen is called: for one person alone it holds only agents. */
export const membersSaid = (): string => (solo ? APP.groupAgents : PLACES.members)
