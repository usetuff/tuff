import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Programación',
  none: 'Sin programar',
  scheduleOf: (what: string) => `Programación de ${what}`,
  at: 'A las',
  time: 'Hora',
  hourly: 'Cada hora a partir de entonces',
  takeOff: 'No ejecutar a una hora fija',
  next: (when: string) => `Próxima ejecución: ${when}`,
  setBy: (name: string) => `Programada por ${name}`,
  paused: 'En pausa. Vuelve a fijar la hora para reanudarla.',
  stopped: (n: number) => `Detenida tras ${n} fallos seguidos. Vuelve a fijar la hora para reanudarla.`,
  checksIn: (name: string) => `${name} lo hará la próxima vez que revise sus tareas.`,
  setUpRunner: 'Configurar un runner',
  inRepeat: (said: string) => `Programación: ${said}`,
  runNow: 'Ejecutar ahora',
  runNowOf: (what: string) => `Ejecutar ${what} ahora`,
  ran: 'Iniciada. Su agente se pondrá con ella pronto.',
  tooSoon: 'Se ejecutó hace menos de 15 minutos. Inténtalo de nuevo más tarde.',
  couldntRun: 'No se pudo ejecutar. Inténtalo de nuevo.',
  agentPaused: 'Su agente está en pausa en esta tarea. Pulsa Continuar para que siga.',
  tryRun: 'Prueba',
  tryRunOf: (what: string) => `Probar ${what}: el agente no cambia nada y dice lo que haría`,
  tried: 'Prueba iniciada. Su agente dirá lo que haría, sin cambiar nada.',
  cantTry: 'Ningún agente puede hacer una prueba ahora. Puede que alguno ya esté trabajando en esta tarea.',
  couldntTry: 'No se pudo iniciar la prueba. Inténtalo de nuevo.',
  scheduledBy: (name: string) => `Programada · por ${name}`,
  runNowBy: (name: string) => `Ejecutada ahora por ${name}`,
  tryRunBy: (name: string) => `Prueba de ${name}`,
  wouldDo: 'Lo que haría',
  wouldDoSeen: 'Cualquiera que pueda ver esta tarea puede leer esto.',
  trialGaveWay: 'Detenida: una ejecución real ocupó su lugar',
  trialUnsupported: 'Su CLI no puede hacer pruebas',
  trialNoToken: 'La prueba no pudo obtener su acceso de solo lectura',
  missed: 'Omitida: su runner no estaba conectado',
  skipped: 'Omitida',
  /* *Todos los días laborables a las 09:00*, *a la 01:00* — the article is the hour's, one o'clock singular. */
  said: (at: TimeWords): string => {
    const one = at.clock.startsWith('01:')
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Cada hora'
      const every = at.hours === 1 ? 'cada hora' : `cada ${at.hours} horas`
      return `${at.days}, ${every} desde ${one ? 'la' : 'las'} ${at.time}`
    }
    return `${at.days} ${one ? 'a la' : 'a las'} ${at.time}`
  },
}
