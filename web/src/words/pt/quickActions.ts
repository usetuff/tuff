import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Ações rápidas',
  on: (handle: string) => `Ações rápidas · ${handle}`,
  mine: 'Suas',
  projects: 'Do projeto',
  none: 'Salve um pedido que você envia sempre, como “Revise isto” ou “Escreva os testes”.',
  add: 'Nova ação rápida',
  edit: (name: string) => `Editar ${name}`,
  name: 'Nome',
  text: 'O que pedir',
  agent: 'Agente',
  noAgent: 'Sem agente',
  shared: 'Para todos no projeto',
  send: 'Enviar como comentário',
  sent: 'Enviado',
  agentGone: 'O agente dela não está neste projeto.',
  tooMany: 'Você pode guardar até 20. Exclua uma antes.',
  failed: 'Não deu certo. Tente de novo.',
}
