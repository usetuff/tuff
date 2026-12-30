import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Endereço do webhook',
  where: 'No Discord, abra as configurações do canal, depois Integrações → Webhooks, e copie o endereço do webhook.',
  willPost:
    'Novas tarefas, tarefas concluídas, comentários e comunicados deste projeto serão publicados nesse canal. Qualquer pessoa nele pode lê-los, mesmo sem estar no Tuff.',
  post: 'Publicar no Discord',
  posting: (name: string, who: string) => `Publicando pelo webhook “${name}”, escolhido por ${who}.`,
  stopped: 'Interrompido: o Tuff não consegue mais publicar neste canal. Cole de novo o endereço de um webhook.',
  stop: 'Parar de publicar',
  noChannel: 'Nenhum canal',
  ownerSets: 'O proprietário do espaço de trabalho pode configurar isso.',
}
