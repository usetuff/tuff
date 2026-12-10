# The product's words, in every language it speaks

One file a screen, in English. Every other language is a folder beside it
with a file of the same name and the same keys — `docs/specs/languages.md`:

```ts
// web/src/words/tasks.ts
export const TASKS = say('tasks', 'TASKS', {
  noAssignee: 'No assignee',
  dueIn: (n: number) => `Due in ${n} days`,
})

// web/src/words/fr/tasks.ts
import type * as en from '../tasks.js'
import type { Words } from '../../data/words.js'

export const TASKS: Words<typeof en.TASKS> = {
  noAssignee: 'Sans responsable',
  dueIn: (n: number) => `Échéance dans ${n} jours`,
}
```

The English is the product's own and is not changed here. The French is
read against it by us; the Portuguese by
a native speaker before it goes live; every
language after them the same way, `docs/specs/languages.md`. A key left
out or one the English does not have is a build that fails, and
`web/test/languages.test.ts` holds each language to the whole of the
English.

The public site's words (`web/src/cloud/words/`) are still kept the old
way, `[en, fr, pt]` on one line through `sayOnSite`: the site speaks those
three only.

## The glossary

Taken from what Slack, Asana, Notion, Todoist, Trello, monday.com, Google,
Microsoft and Apple say in their French, Brazilian Portuguese and Spanish
interfaces, so that nothing here reads as a translation. One word for one
thing, everywhere. The Portuguese and Spanish columns were gathered from
those products' help and screens and from memory of them, and wait for a
native speaker's reading (`docs/specs/languages.md`, "Offered, written,
heard"); the rows marked "to be read by the reviewer" are the ones least
sure. A language after these adds its column here before its words.

| English | French | Portuguese (Brazil) | Spanish | Taken from (fr) | Taken from (pt) | Taken from (es) |
| --- | --- | --- | --- | --- | --- | --- |
| Sign in / Sign out | Se connecter / Se déconnecter | Entrar / Sair | Iniciar sesión / Cerrar sesión | Slack, Microsoft | Microsoft, Google | Slack, Google |
| Sign up / Create an account | S’inscrire / Créer un compte | Criar conta · Cadastre-se | Registrarse / Crear una cuenta | Asana, Trello | Asana, Trello | Asana, Trello |
| Password · Forgot your password? | Mot de passe · Mot de passe oublié ? | Senha · Esqueceu a senha? | Contraseña · ¿Has olvidado tu contraseña? | Slack | Google | Google |
| Two-factor authentication | Authentification à deux facteurs | Autenticação de dois fatores | Autenticación en dos pasos | Slack | Slack | Slack, Google |
| Verification code · code | Code de validation · code | Código de verificação · código | Código de verificación · código | Slack | Google, Slack | Google, Slack |
| Recovery codes | Codes de secours | Códigos de backup | Códigos de recuperación | Slack, Google, Notion | Google, Slack | Notion, GitHub |
| Passkey | Clé d’accès | Chave de acesso | Llave de acceso | Google, Apple | Google, Apple | Google, Apple |
| Account · Settings | Compte · Paramètres | Conta · Configurações | Cuenta · Configuración | Slack, Notion | Slack, Notion, Google | Slack, Notion, Google |
| Workspace | Espace de travail | Espaço de trabalho | Espacio de trabajo | Slack, Notion | Slack, Notion | Slack, Notion |
| Owner · Admin · Member · Guest · Client | Propriétaire · Administrateur · Membre · Invité · Client | Proprietário · Administrador · Membro · Convidado · Cliente | Propietario · Administrador · Miembro · Invitado · Cliente | Slack, Notion | Slack, Notion | Slack, Notion |
| People & Agents (the place) | Personnes et agents | Pessoas e agentes | Personas y agentes | Slack's People & user groups | — | — |
| People (a project's) | Personnes | Pessoas | Personas | — | — | — |
| Invite · Invitation | Inviter · Invitation | Convidar · Convite | Invitar · Invitación | Asana | Asana, Slack | Slack, Asana |
| Project · Projects | Projet · Projets | Projeto · Projetos | Proyecto · Proyectos | all | all | all |
| My Tasks | Mes tâches | Minhas tarefas | Mis tareas | Asana | Asana | Asana |
| Task · Sub-task | Tâche · Sous-tâche | Tarefa · Subtarefa | Tarea · Subtarea | Asana, Todoist | Asana, Todoist | Asana |
| Assignee · Assign · Unassigned | Responsable · Attribuer · Non attribuée | Responsável · Atribuir · Sem responsável | Responsable · Asignar · Sin asignar | Asana, Todoist, Microsoft | Asana | Asana |
| Subscribe / Unsubscribe · Subscribed | Suivre / Ne plus suivre · Suivie | Seguir / Deixar de seguir · Seguindo | Seguir / Dejar de seguir · Siguiendo | Slack, Asana | Asana, Slack | Asana, Slack |
| Mention · @everyone | Mention · @tous | Menção · @todos | Mención · @todos | Slack | Slack | Slack |
| List · Board · Column · Card | Liste · Tableau · Colonne · Carte | Lista · Quadro · Coluna · Cartão | Lista · Tablero · Columna · Tarjeta | Trello | Trello | Trello |
| Label | Étiquette | Etiqueta | Etiqueta | Asana, Todoist | Trello, Todoist | Asana, Trello, Todoist |
| Priority | Priorité | Prioridade | Prioridad | Todoist | Todoist | Todoist, Asana |
| Due · Due date · Starts | Échéance · Date d’échéance · Début | Prazo · Data de entrega · Início | Vence · Fecha de vencimiento · Empieza | Microsoft, Asana | Trello, Asana | Trello, Microsoft To Do |
| Done · Finish · Reopen | Terminée · Terminer · Rouvrir | Concluída · Concluir · Reabrir | Completada · Completar · Reabrir | Microsoft, Notion | Asana, Microsoft To Do | Asana, Todoist |
| Overdue | En retard | Atrasada | Vencida | — | — | Trello, Microsoft To Do |
| Repeat · Doesn’t repeat · Every day · Every weekday · Every Friday | Répéter · Ne se répète pas · Tous les jours · Tous les jours ouvrés · Tous les vendredis | Repetir · Não se repete · Todos os dias · Todos os dias úteis · Toda sexta-feira | Repetir · No se repite · Todos los días · Todos los días laborables · Todos los viernes | Google Calendar, Todoist | Google Agenda | Google Calendar |
| Sprint | Sprint | Sprint | Sprint | — | — | Jira, Linear |
| Archive / Unarchive · Restore | Archiver / Désarchiver · Restaurer | Arquivar / Desarquivar · Restaurar | Archivar / Desarchivar · Restaurar | Notion, Gmail | Gmail, Notion | Notion, Gmail |
| Bin · Delete forever | Corbeille · Supprimer définitivement | Lixeira · Excluir permanentemente | Papelera · Eliminar definitivamente | Google Drive, Notion | Google Drive | Google Drive, Notion |
| Notifications · Mark all as read | Notifications · Tout marquer comme lu | Notificações · Marcar tudo como lido | Notificaciones · Marcar todo como leído | Microsoft | Gmail, Microsoft | Gmail, Microsoft |
| Activity | Activité | Atividade | Actividad | Slack, Microsoft | Slack | Slack |
| Chat (the place, every room) | Discussions | Conversas | Conversaciones | — | Slack (its word for channels and DMs together) | Slack |
| Chat (a project's tab) | Discussion | Chat | Chat | — | Microsoft Teams, Google Chat | Microsoft Teams, Google Chat |
| Channel · Direct message | Canal (canaux) · Message direct | Canal (canais) · Mensagem direta | Canal · Mensaje directo | Slack | Slack | Slack |
| Thread · Reply · Replies | Fil de discussion · Répondre · Réponses | Tópico · Responder · Respostas | Hilo · Responder · Respuestas | Slack, Microsoft | to be read by the reviewer | Slack |
| Pin / Unpin | Épingler / Désépingler | Fixar / Desafixar | Fijar / Dejar de fijar | Slack | Slack, WhatsApp | Slack |
| Message · Send | Message · Envoyer | Mensagem · Enviar | Mensaje · Enviar | Slack | Slack | Slack |
| Reaction · Comment | Réaction · Commentaire | Reação · Comentário | Reacción · Comentario | Slack, Notion | Slack, Notion | Slack, Notion |
| Announcements · Announcement · Post (verb) | Annonces · Annonce · Publier | Comunicados · Comunicado · Publicar | Anuncios · Anuncio · Publicar | Microsoft | to be read by the reviewer | Microsoft Teams |
| Files (the tab) · Docs · Images · Uploads · Links (its types) | Fichiers · Documents · Images · Importations · Liens | Arquivos · Documentos · Imagens · Uploads · Links | Archivos · Documentos · Imágenes · Subidas · Enlaces | Google Drive, Slack | Google Drive | Google Drive |
| Recent · My documents · Shared with me | Récents · Mes documents · Partagés avec moi | Recentes · Meus documentos · Compartilhados comigo | Recientes · Mis documentos · Compartidos conmigo | Google Drive | Google Drive | Google Drive |
| Type · All types · Filter (Files' filters) | Type · Tous les types · Filtrer | Tipo · Todos os tipos · Filtrar | Tipo · Todos los tipos · Filtrar | Google Drive | Google Drive | Google Drive |
| Move to… · Moved to Brand | Déplacer vers… · Déplacé vers Brand | Mover para… · Movido para Brand | Mover a… · Movido a Brand | Google Drive | Google Drive | Google Drive |
| Recently Deleted (a project's Files) · 30 days left | Suppressions récentes · Il reste 30 jours | Apagados recentemente · Faltam 30 dias | Eliminados recientemente · Quedan 30 días | Apple (Files, Photos, Notes) | Apple (Arquivos, Fotos, Notas) | Apple |
| Document · Folder · File · Link | Document · Dossier · Fichier · Lien | Documento · Pasta · Arquivo · Link | Documento · Carpeta · Archivo · Enlace | — | — | Google Drive |
| Upload | Importer (a button) · Ajouter un fichier | Fazer upload (a button) · Enviar arquivo | Subir | Slack | Google Drive | Google Drive, Slack |
| Download | Télécharger | Baixar | Descargar | — | Google | Google |
| Search | Rechercher | Pesquisar | Buscar | Todoist, Notion | Notion, Google | Slack, Notion, Google |
| Keyboard shortcuts | Raccourcis clavier | Atalhos de teclado | Atajos de teclado | Todoist | Todoist, Google | Google, Todoist |
| Undo | Annuler (name the action where Cancel is beside it: *Annuler le déplacement*) | Desfazer (name the action where Cancel is beside it: *Desfazer a movimentação*) | Deshacer | Slack, Gmail | Gmail, Slack | Gmail, Slack |
| Copy link | Copier le lien | Copiar link | Copiar enlace | Google, Todoist | Google, Todoist | Google, Notion |
| Plan · Free plan · Upgrade | Forfait · Forfait gratuit · Passer à un forfait supérieur | Plano · Plano gratuito · Fazer upgrade | Plan · Plan gratuito · Mejorar el plan | Slack, Notion, monday.com | Slack, Notion | Slack, Notion |
| Billing · Seat | Facturation · Place | Faturamento · Licença | Facturación · Puesto | Notion | Notion, Microsoft | Slack, Notion |
| Token | Jeton | Token | Token | Asana | GitHub | GitHub |
| Agent · MCP server | Agent · Serveur MCP | Agente · Servidor MCP | Agente · Servidor MCP | Notion, monday.com | — | Notion |
| Offline | Hors ligne | Offline | Sin conexión | Notion, Apple | Notion | Google, Notion |
| Theme · Light · Dark · System | Thème · Clair · Sombre · Système | Tema · Claro · Escuro · Sistema | Tema · Claro · Oscuro · Sistema | Apple | Apple, Google | Apple, Google |
| Time · Log time | Temps · Saisir du temps | Tempo · Registrar tempo | Tiempo · Registrar tiempo | — | — | — |
| Time log | Journal de temps | Registro de tempo | Registro de tiempo | — | — | — |
| Today · Tomorrow · Yesterday | Aujourd’hui · Demain · Hier | Hoje · Amanhã · Ontem | Hoy · Mañana · Ayer | Todoist | Todoist | Todoist |
| Just now · 5m ago · 2h ago | À l’instant · Il y a 5 min · Il y a 2 h | Agora mesmo · Há 5 min · Há 2 h | Ahora mismo · Hace 5 min · Hace 2 h | CLDR | CLDR | CLDR |
| Load more · Show all | Afficher plus · Tout afficher | Carregar mais · Mostrar tudo | Cargar más · Mostrar todo | Slack, Notion | Slack, Notion | Slack, Notion |
| Cancel · Save · Close · Done · Continue · Back · Next | Annuler · Enregistrer · Fermer · Terminé · Continuer · Retour · Suivant | Cancelar · Salvar · Fechar · Concluído · Continuar · Voltar · Avançar | Cancelar · Guardar · Cerrar · Listo · Continuar · Atrás · Siguiente | Slack, Google, Microsoft | Google, Microsoft | Google, Microsoft |
| Delete · Remove · Edit · Duplicate | Supprimer · Retirer · Modifier · Dupliquer | Excluir · Remover · Editar · Duplicar | Eliminar · Quitar · Editar · Duplicar | — | Google, Microsoft | Google, Microsoft |
| Template · Save as template · Rename | Modèle · Enregistrer comme modèle · Renommer | Modelo · Salvar como modelo · Renomear | Plantilla · Guardar como plantilla · Cambiar nombre | Notion, Asana | Notion, Asana | Notion, Asana |
| Leave (a project, a channel) | Quitter (*Quitter le projet*) | Sair (*Sair do projeto*) | Salir (*Salir del proyecto*) | Slack, Asana | Slack, Asana | Slack, Asana |
| Try again | Réessayez. | Tente novamente. | Inténtalo de nuevo. | Google, Microsoft | Google, Microsoft | Google, Microsoft |
| Version · Release notes · Security update | Version · Notes de version · Mise à jour de sécurité | Versão · Notas da versão · Atualização de segurança | Versión · Notas de la versión · Actualización de seguridad | Apple, Microsoft | Apple, Microsoft | Apple, Microsoft |
| Backup · Dismiss (a notice) | Sauvegarde · Ignorer | Backup · Dispensar | Copia de seguridad · Descartar | Apple, Microsoft | Google, Android | Google, Android |

## How the French is written

- **Vous**, always.
- **Buttons are infinitives** — *Enregistrer*, *Ajouter une tâche*,
  *Marquer comme lu*. **Instructions are imperatives** — *Choisissez une
  conversation.*, *Saisissez le code.*
- **Sentence case**, as in English.
- **Empty states**: *Aucune tâche pour l’instant*, *Aucun message*.
- **Errors** say what happened and what to do, and end with a full stop:
  *Impossible d’enregistrer. Vérifiez votre connexion et réessayez.*
- **Agreement**: a task is feminine — *terminée*, *attribuée*, *suivie*;
  a project, a document, a message masculine.
- **Typography**: a narrow no-break space (U+202F, ` `) before `?`, `!`
  and `;`; a no-break space (U+00A0, ` `) before `:` and inside « »;
  the apostrophe `’`; the ellipsis `…`. Numbers and dates from `LOCALE`.
- **Counts**: `one(n)` from `data/words.ts` — French counts 0 and 1 as one.
- Product names and things people type are never translated: Tuff, Slack,
  Claude, ChatGPT, MCP, a task's title.

## How the Portuguese is written

- **Você**, always — never *tu*, never *o senhor*.
- **Buttons are infinitives** — *Salvar*, *Cancelar*, *Adicionar tarefa*,
  *Marcar como lido*. **Instructions are imperatives** — *Escolha uma
  conversa.*, *Digite o código.*
- **Sentence case**, as in English: *Nova tarefa*, not *Nova Tarefa*.
- **Empty states**: *Nenhuma tarefa ainda*, *Nenhuma mensagem*.
- **Errors** say what happened and what to do, and end with a full stop:
  *Não foi possível salvar. Verifique sua conexão e tente novamente.*
- **Agreement**: a task is feminine — *concluída*, *atribuída*, *atrasada*;
  a project, a document, a message masculine (*mensagem* is feminine:
  *mensagem enviada*).
- **Typography**: no space before `?`, `!`, `:` or `;`; quotes are
  “aspas curvas” (and ‘simples’ inside them), never « »; the ellipsis `…`.
  Numbers and dates from `LOCALE` (`pt-BR`: *5 de out.*, *1.234,5*).
- **Counts**: `one(n)` — Portuguese counts 0 and 1 as one, as French does.
- **No calques**: *há 5 min*, not *5 min atrás*; *Nenhuma tarefa ainda*,
  not *Não há tarefas ainda*; *Excluir*, not *Deletar*.
- Product names and things people type are never translated.

## How the Spanish is written

The template for every language after it — `docs/specs/languages.md`.

- **Tú**, always, as Slack, Notion and Asana say it in Spanish — never
  *usted*. Spain's Spanish (`es-ES`: *añadir*, *ordenador*), kept as
  neutral as it allows: no *vosotros* forms where a sentence can be
  turned to avoid them.
- **Buttons are infinitives** — *Guardar*, *Añadir tarea*, *Marcar como
  leído*. **Instructions are imperatives** — *Elige una conversación.*,
  *Escribe el código.*
- **Sentence case**, as in English: *Nueva tarea*, not *Nueva Tarea*.
- **Empty states**: *Aún no hay tareas*, *No hay mensajes*.
- **Errors** say what happened and what to do, and end with a full stop:
  *No se pudo guardar. Inténtalo de nuevo.*
- **Agreement**: a task, a folder, a label, a list are feminine —
  *completada*, *asignada*, *vencida*; a project, a document, an
  announcement, a message, a file, a channel masculine. A feed line on the
  thing itself agrees with it: *la creó*, *lo creó* (`SAID.feminine`).
- **Typography**: an opening `¿` and `¡`; no space before `?`, `!`, `:` or
  `;`; quotes “ ”; the ellipsis `…`. Numbers and dates from `LOCALE`
  (`es-ES`: *5 oct*, *1234*, *12 345*). One o'clock takes the singular:
  *a la 1:00*, *a las 9:00*.
- **Counts**: `one(n)` — Spanish counts only 1 as one.
- **No calques**: *hace 5 min*, not *5 min atrás*; *Eliminar* for delete
  and *Quitar* for remove, not *Borrar*; *Iniciar sesión*, never
  *loguearse*; no *customizar*, *setear*, *resetear*.
- Product names, code and things people type are never translated; *runner*,
  *token*, *webhook*, *prompt*, *pull request*, *issue* and *commit* stay
  as developers say them in Spanish.
