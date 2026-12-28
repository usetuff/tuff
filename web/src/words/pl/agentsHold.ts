import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Agenci są zatrzymani.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Włącz agentów',
  stopAll: 'Zatrzymaj wszystkich agentów',
  stopAllEllipsis: 'Zatrzymaj wszystkich agentów…',
  stopHint: 'Zatrzymuje naraz wszystkich agentów w tej przestrzeni roboczej.',
  stoppedHead: 'Agenci są zatrzymani',
  stoppedHint: 'Żaden agent nie pracuje, dopóki nie włączysz ich ponownie.',
  ask: 'Zatrzymać wszystkich agentów?',
  going: 'Trwająca praca zostaje zatrzymana. Nie zacznie się sama od nowa.',
  nothingNew: 'Nic nowego się nie zaczyna. Praca zlecona agentom czeka, aż ich włączysz.',
  schedules: 'Harmonogramy czekają. Uruchomienia pominięte w tym czasie nie są nadrabiane.',
  reading: 'Agenci, połączenia MCP i tokeny API mogą czytać, ale nie mogą niczego zmieniać.',
  deleted: 'Nic nie jest usuwane.',
  stopping: 'Zatrzymywanie…',
  couldntStop: 'Nie udało się zatrzymać agentów. Spróbuj ponownie.',
  couldntTurnOn: 'Nie udało się włączyć agentów. Spróbuj ponownie.',
}
