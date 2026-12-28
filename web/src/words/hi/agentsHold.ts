import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'एजेंट रोक दिए गए हैं।',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'एजेंट चालू करें',
  stopAll: 'सभी एजेंट रोकें',
  stopAllEllipsis: 'सभी एजेंट रोकें…',
  stopHint: 'इस वर्कस्पेस के सभी एजेंट को एक साथ रोकता है।',
  stoppedHead: 'एजेंट रोक दिए गए हैं',
  stoppedHint: 'जब तक आप उन्हें फिर से चालू नहीं करते, कोई एजेंट काम नहीं करता।',
  ask: 'सभी एजेंट रोकें?',
  going: 'अभी चल रहा काम रुक जाता है। वह अपने-आप फिर शुरू नहीं होता।',
  nothingNew: 'कुछ नया शुरू नहीं होता। एजेंट को दिया गया काम तब तक इंतज़ार करता है जब तक आप उन्हें चालू नहीं करते।',
  schedules: 'शेड्यूल इंतज़ार करते हैं। इस बीच छूटे रन छोड़ दिए जाते हैं।',
  reading: 'एजेंट, MCP कनेक्शन और API टोकन पढ़ सकते हैं, लेकिन कुछ बदल नहीं सकते।',
  deleted: 'कुछ भी मिटाया नहीं जाता।',
  stopping: 'रुक रहा है…',
  couldntStop: 'एजेंट रोके नहीं जा सके। फिर से कोशिश करें।',
  couldntTurnOn: 'एजेंट चालू नहीं किए जा सके। फिर से कोशिश करें।',
}
