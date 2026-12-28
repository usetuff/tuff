import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Los agentes están detenidos.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Activar los agentes',
  stopAll: 'Detener todos los agentes',
  stopAllEllipsis: 'Detener todos los agentes…',
  stopHint: 'Detiene a la vez todos los agentes de este espacio de trabajo.',
  stoppedHead: 'Los agentes están detenidos',
  stoppedHint: 'Ningún agente trabaja hasta que los vuelvas a activar.',
  ask: '¿Detener todos los agentes?',
  going: 'El trabajo en curso se detiene. No vuelve a empezar solo.',
  nothingNew: 'No empieza nada nuevo. El trabajo asignado a los agentes espera hasta que los actives.',
  schedules: 'Las programaciones esperan. Las ejecuciones perdidas mientras tanto se omiten.',
  reading: 'Los agentes, las conexiones MCP y los tokens de API pueden leer, pero no pueden cambiar nada.',
  deleted: 'No se elimina nada.',
  stopping: 'Deteniendo…',
  couldntStop: 'No se pudieron detener los agentes. Inténtalo de nuevo.',
  couldntTurnOn: 'No se pudieron activar los agentes. Inténtalo de nuevo.',
}
