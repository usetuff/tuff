import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Nombre del proyecto',
  waitingForUpload: 'Esperando a que termine la subida…',
  toCreate: '⌘↵ para crear',
  theNewTask: 'la nueva tarea',
  taskTitle: 'Título de la tarea',
  noList: 'Sin lista',
  noOne: 'Nadie',
  labels: (n: number) => (one(n) ? `${n} etiqueta` : `${n} etiquetas`),
  dueOfNewTask: 'Fecha de vencimiento de la nueva tarea',
  startOfNewTask: 'Fecha de inicio de la nueva tarea',
  postTitle: 'Título del anuncio',
  writePost: 'Escribe tu anuncio…',
  post: 'Publicar',
  saveDraft: 'Guardar borrador',
  toPost: '⌘↵ para publicar',
  createMore: 'Crear más',
  taskCreated: 'Tarea creada',
  openIt: 'Abrir',
  startFrom: 'Empezar desde una plantilla',
  noTemplates: 'Aún no hay plantillas',
  noTemplatesHint: 'Guarda una tarea como plantilla desde su menú ⋯.',
  templateOptions: (name: string) => `Opciones de ${name}`,
  templateName: 'Nombre de la plantilla',
  rename: 'Cambiar nombre',
  deleteTemplate: 'Eliminar plantilla',
  addsSubtasks: (n: number) => (one(n) ? `Añade ${n} subtarea` : `Añade ${n} subtareas`),
}
