import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Asignadas',
  created: 'Creadas',
  subscribed: 'Siguiendo',
  noneAssigned: 'No tienes tareas asignadas',
  noneAssignedBody: 'Aquí aparecen las tareas que se te asignen en cualquier proyecto.',
  noneCreated: 'No has creado ninguna tarea',
  noneCreatedBody: 'Aquí aparecen las tareas que crees en cualquier proyecto.',
  noneSubscribed: 'No sigues ninguna tarea',
  noneSubscribedBody: 'Sigues las tareas que creas o comentas, y aparecen aquí.',
  noActivity: 'Aún no hay actividad',
  noActivityBody: 'Aquí aparecen las tareas que creas, cambias, completas o comentas, de la más reciente a la más antigua.',
}
