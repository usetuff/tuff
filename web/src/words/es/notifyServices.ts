import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Otras aplicaciones',
  ntfyAbout: 'Recibe tus notificaciones en la aplicación ntfy, desde ntfy.sh o tu propio servidor.',
  discordAbout: 'Recibe tus notificaciones en un canal tuyo de Discord.',
  setUp: 'Configurar',
  topicAddress: 'Dirección del tema',
  topicWhere:
    'Suscríbete a un tema en la aplicación ntfy y pega aquí su dirección. Elige un nombre difícil de adivinar: quien lo sepa puede leer tus notificaciones.',
  token: 'Token de acceso, si el tema lo pide',
  sharedLimit:
    'ntfy.sh limita cuántos mensajes puede enviar Tuff, y todos aquí comparten ese límite. Con el token de una cuenta de pago de ntfy.sh tienes el tuyo.',
  willSend:
    'Recibirás las mismas notificaciones que en tus dispositivos: un título y una línea sobre lo que pasó. Las horas de silencio se aplican.',
  channelSees: 'Cualquiera que esté en ese canal puede leerlas.',
  sendingTo: (where: string) => `Se envía a ${where}`,
  lastSent: (when: string) => `último envío ${when}`,
  nothingYet: 'nada enviado todavía',
  test: 'Enviar una prueba',
  testSent: 'Prueba enviada. Comprueba que ha llegado.',
  failed: 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.',
  errUnreachable: 'El servidor no responde.',
  errPrivate: 'Ese servidor está en una red privada y Tuff no puede enviar allí.',
  errNotNtfy: 'Ese servidor no responde como ntfy. Revisa la dirección.',
  errBusy: 'El servicio está recibiendo demasiados mensajes.',
  errMessage: 'El servicio no aceptó la última notificación.',
  errOther: 'La última notificación no llegó.',
  trying: 'Tuff lo intentará de nuevo.',
  endRefused: 'Detenido: ntfy rechazó el tema o el token. Configúralo de nuevo.',
  endGone: 'Detenido: ese webhook ya no existe. Configúralo de nuevo.',
  endUnreachable: 'Detenido: nada ha llegado en tres días. Configúralo de nuevo.',
  endSignedOut: 'Se desactivó al cerrar la sesión en tus dispositivos. Configúralo de nuevo.',
  endOther: 'Detenido. Configúralo de nuevo.',
  alsoStops: 'Cerrar sesión en los otros dispositivos también deja de enviar tus notificaciones a ntfy y Discord.',
}
