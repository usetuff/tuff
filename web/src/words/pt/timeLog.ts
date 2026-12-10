import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Abrir registro de tempo',
  back: 'Configurações',
  title: 'Registro de tempo',
  when: 'Datas',
  thisWeek: 'Esta semana',
  lastWeek: 'Semana passada',
  thisMonth: 'Este mês',
  lastMonth: 'Mês passado',
  custom: 'Personalizado',
  from: 'De',
  to: 'Até',
  total: 'Total',
  people: 'Pessoas',
  everyone: 'Todos',
  noTask: 'Nenhuma tarefa',
  deletedTask: 'Tarefa excluída',
  someone: 'Alguém',
  nothing: 'Nenhum tempo registrado nessas datas.',
  nothingTheirs: (name: string) => `${name} não registrou tempo nessas datas.`,
  more: 'Mostrar mais',
  couldNotLoad: 'Não foi possível carregar o registro de tempo. Tente novamente.',
  onlyTheirs: (name: string) => `Mostrar só o tempo de ${name}`,
}
