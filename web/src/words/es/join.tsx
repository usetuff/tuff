import type { ReactNode } from 'react'
import type * as en from '../join.js'
import type { Words } from '../../data/words.js'

export const JOIN: Words<typeof en.JOIN> = {
  docTitle: 'Unirse — Tuff',
  docTitleIn: (workspace: string) => `Unirse — ${workspace}`,
  couldntJoin: 'No se pudo unir. Inténtalo de nuevo.',
  enterAll: 'Escribe tu nombre, tu correo electrónico y tu contraseña.',
  codeMismatch: 'Ese código no coincide.',
  confirmFirst: 'Antes confirma tu correo electrónico. Abre el enlace que te hemos enviado para elegir una contraseña y después únete.',
  confirmFirstNoMail:
    'Tu correo electrónico no está confirmado y este servidor aún no puede enviar correos. Pide al propietario del servidor que configure el correo o que vuelva a invitarte.',
  noLonger: 'Este enlace ya no es válido',
  noLongerBody: 'Ya se usó, caducó o se canceló. Pide uno nuevo a la persona que te invitó.',
  theWorkspace: 'el espacio de trabajo',
  alreadyIn: (where: string) => `Ya estás en ${where}`,
  signedInAnd: (name: string, where: string) => `Has iniciado sesión como ${name} y ${where} es uno de tus espacios de trabajo.`,
  open: (where: string) => `Abrir ${where}`,
  join: (where: string) => `Unirse a ${where}`,
  signedInAs: (name: string, email: string) => `Has iniciado sesión como ${name} (${email}).`,
  sentTo: (email: string) => `Esta invitación se envió a ${email}.`,
  joining: 'Uniéndote…',
  anotherAccount: 'Usar otra cuenta',
  byEmail: 'Escribe tu correo electrónico. Te enviaremos un enlace para unirte.',
  sendLink: 'Enviar enlace',
  enterEmail: 'Escribe tu correo electrónico.',
  sentToOpen: (email: ReactNode) => <>Hemos enviado un enlace a {email}. Ábrelo para unirte.</>,
  linkLasts: '¿No lo encuentras? Mira en la carpeta de spam o pide otro.',
  signInJoin: 'Iniciar sesión y unirse',
  enterBoth: 'Escribe tu correo electrónico y tu contraseña.',
  linkInstead: 'Recibir un enlace por correo',
  notSignedIn: 'Ese correo electrónico y esa contraseña no funcionaron. Únete con el enlace que enviamos o inténtalo de nuevo.',
  newOrNot: '¿Es tu primera vez en Tuff? Elige una contraseña. ¿Ya tienes una cuenta? Usa su correo electrónico y su contraseña.',
  yourName: 'Tu nombre',
  email: 'Correo electrónico',
  code: 'Código de tu aplicación o un código de recuperación',
  joinButton: 'Unirse',
}
