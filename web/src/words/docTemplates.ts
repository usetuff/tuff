import { say } from '../data/words.js'

/**
 * Starting a document from a shape, and saving one as a shape.
 * The words inside the four built in are
 * the shared schema's (`DOC_TEMPLATES`), in both languages; these are what
 * the screen calls them. "Template" and "modèle", as Notion and Google Docs
 * say it in each language.
 */
export const DOC_TEMPLATE = say('docTemplates', 'DOC_TEMPLATE', {
  templates: 'Templates',
  template: 'Template',
  /* The four built in, as the menu names them. */
  brief: 'Brief',
  meeting: 'Meeting notes',
  spec: 'Spec',
  report: 'Client report',
  /* One saved by somebody here, and the project it lives in. */
  inProject: (name: string) => `In ${name}`,
  /* On a document's ⋯. */
  saveAsTemplate: 'Save as template',
  savedAsTemplate: 'Saved as a template',
  noLongerTemplate: 'No longer a template',
  couldNotSave: 'Couldn’t save it as a template',
})
