import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Acciones rápidas',
  on: (handle: string) => `Acciones rápidas · ${handle}`,
  mine: 'Tuyas',
  projects: 'Del proyecto',
  none: 'Guarda una petición que envías a menudo, como «Revisa esto» o «Escribe las pruebas».',
  add: 'Nueva acción rápida',
  edit: (name: string) => `Editar ${name}`,
  name: 'Nombre',
  text: 'Qué pedir',
  agent: 'Agente',
  noAgent: 'Sin agente',
  shared: 'Para todos en el proyecto',
  send: 'Enviar como comentario',
  sent: 'Enviado',
  agentGone: 'Su agente no está en este proyecto.',
  tooMany: 'Puedes guardar hasta 20. Elimina una primero.',
  failed: 'No ha funcionado. Inténtalo de nuevo.',
}
