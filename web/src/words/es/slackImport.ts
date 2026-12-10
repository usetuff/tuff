import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'Esa exportación no contiene ningún canal.',
  notAnExport: 'No se pudo leer este archivo como una exportación de Slack. Usa el .zip de Importar/exportar datos en Slack.',
  stopped: 'La importación se detuvo a medias. Los mensajes que llegaron se conservan, pero el resto no se puede añadir aquí.',
  attachedInSlack: (name: string) => `Adjunto en Slack: ${name}`,
  importFromSlack: 'Importar desde Slack',
  howTo: 'Cómo exportar desde Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${done} de ${of} ${what === 'files' ? (one(of) ? 'archivo' : 'archivos') : one(of) ? 'mensaje' : 'mensajes'}`,
  brings: 'Importa hilos, nombres, horas y archivos.',
  import: 'Importar',
  days: (n: number) => (one(n) ? `${n} día` : `${n} días`),
  gotIt: 'Entendido',
  freePlan:
    'Una exportación estándar solo incluye los canales públicos. Los canales privados y los mensajes directos requieren un plan de pago de Slack y la aprobación de Slack para exportar todas las conversaciones. Con el plan gratuito de Slack, la exportación abarca los últimos 90 días de mensajes y archivos.',
  step1: 'Abre la configuración del espacio de trabajo',
  step1Said:
    'En Slack, desde un ordenador, haz clic en Admin en la barra lateral y después en Configuración del espacio de trabajo. Solo los propietarios y administradores del espacio de trabajo de Slack pueden hacerlo.',
  home: 'Inicio',
  dms: 'MD',
  admin: 'Admin',
  manageMembers: 'Gestionar miembros',
  workspaceSettings: 'Configuración del espacio de trabajo',
  billing: 'Facturación',
  step2: 'Seguridad → Importar/exportar datos',
  step2Said:
    'La configuración del espacio de trabajo se abre en tu navegador. Abre la pestaña Seguridad y haz clic en Importar/exportar datos.',
  settings: 'Configuración',
  security: 'Seguridad',
  permissions: 'Permisos',
  authentication: 'Autenticación',
  importExport: 'Importar/exportar datos',
  step3: 'Elige las fechas y haz clic en Iniciar exportación',
  step3Said:
    'En la pestaña Exportar, elige un intervalo de fechas o deja Todo el historial, y haz clic en Iniciar exportación. Slack crea el archivo en segundo plano.',
  export: 'Exportar',
  dateRange: 'Intervalo de fechas de exportación: Todo el historial ▾',
  startExport: 'Iniciar exportación',
  step4: 'Descarga el .zip',
  step4Said:
    'Slack te envía un correo cuando está listo. Abre el enlace del correo y haz clic en Listo para descargar para guardar el .zip.',
  exportReady: '✉ Tu exportación de Slack está lista',
  workspaceExport: 'Exportación del espacio de trabajo · .zip',
  readyForDownload: 'Listo para descargar',
  step5: 'Impórtalo aquí',
  step5Said: 'De vuelta aquí, haz clic en Importar desde Slack, elige el .zip, selecciona el canal y haz clic en Importar.',
  exampleChannel: '◉ #general · 120 días',
}
