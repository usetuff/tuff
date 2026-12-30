import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Outros aplicativos',
  ntfyAbout: 'Receba suas notificações no aplicativo ntfy, pelo ntfy.sh ou pelo seu próprio servidor.',
  discordAbout: 'Receba suas notificações em um canal seu no Discord.',
  setUp: 'Configurar',
  topicAddress: 'Endereço do tópico',
  topicWhere:
    'Inscreva-se em um tópico no aplicativo ntfy e cole o endereço dele aqui. Escolha um nome difícil de adivinhar: quem souber o nome pode ler suas notificações.',
  token: 'Token de acesso, se o tópico exigir',
  sharedLimit:
    'O ntfy.sh limita quantas mensagens o Tuff pode enviar, e todos aqui dividem esse limite. Com o token de uma conta paga do ntfy.sh, você tem o seu.',
  willSend:
    'Você vai receber as mesmas notificações dos seus dispositivos: um título e uma linha sobre o que aconteceu. O horário de silêncio também vale aqui.',
  channelSees: 'Qualquer pessoa nesse canal pode ler.',
  sendingTo: (where: string) => `Enviando para ${where}`,
  lastSent: (when: string) => `último envio ${when}`,
  nothingYet: 'nada enviado ainda',
  test: 'Enviar um teste',
  testSent: 'Teste enviado. Confira se chegou.',
  failed: 'Não foi possível salvar. Verifique sua conexão e tente novamente.',
  errUnreachable: 'O servidor não está respondendo.',
  errPrivate: 'Esse servidor está em uma rede privada, e o Tuff não pode enviar para lá.',
  errNotNtfy: 'Esse servidor não responde como o ntfy. Confira o endereço.',
  errBusy: 'O serviço está recebendo mensagens demais.',
  errMessage: 'O serviço não aceitou a última notificação.',
  errOther: 'A última notificação não chegou.',
  trying: 'O Tuff vai tentar de novo.',
  endRefused: 'Parado: o ntfy recusou o tópico ou o token. Configure de novo.',
  endGone: 'Parado: esse webhook não existe mais. Configure de novo.',
  endUnreachable: 'Parado: nada chegou em três dias. Configure de novo.',
  endSignedOut: 'Desativado quando seus dispositivos foram desconectados. Configure de novo.',
  endOther: 'Parado. Configure de novo.',
  alsoStops: 'Encerrar a sessão nos outros dispositivos também para o envio das suas notificações para o ntfy e o Discord.',
}
