import { useEffect, useState } from 'react'
import { api } from '../data/api.js'
import { Icon } from './glyphs.jsx'
import { Choice, Hairline, Popover } from './kit.jsx'
import { PeoplePicker, useCandidates, warmCandidates } from './Channels.jsx'
import { CHANNELS } from '../words/channels.js'
import { MORE } from '../data/words.js'
import { FILE_DETAIL as W } from '../words/fileDetail.js'

/** Who a written document is for. */
export type Audience = 'author' | 'chosen' | 'project'
/** Who may change it. */
export type Editors = 'all' | 'author' | 'chosen'

const primary = {
  background: 'var(--accent)',
  borderRadius: 'var(--r-pill)',
  color: 'var(--on-accent)',
} as const

const quiet = {
  background: 'var(--track)',
  color: 'var(--ink-2)',
} as const

/**
 * Who sees a written document, in its head: **Publish** on its author's
 * draft, and once published what it is — everyone on the project, or the
 * people it was shared with — opening the same panel to whoever may change
 * it. The server decides (`file.share`) and says so in `may_share`.
 */
export function DocAccess({
  fileId,
  projectId,
  authorId,
  meId,
  audience,
  readerIds,
  looseFiles = 0,
  mayShare,
  editors = 'all',
  editorIds = [],
  mayChooseEditors = false,
  forAgents = false,
  authorName,
  onChange,
  onSettled,
  onEditors,
  onSaid,
}: {
  fileId: string
  projectId: string
  authorId: string | undefined
  meId: string
  audience: Audience
  readerIds: string[]
  /** Pictures and files its body shows that it does not hold. */
  looseFiles?: number
  mayShare: boolean
  /** Who may change it, and whether this reader says so (`file.editors`). */
  editors?: Editors
  editorIds?: string[]
  mayChooseEditors?: boolean
  /** Marked for agents: the line under the choice says what it means for them. */
  forAgents?: boolean
  authorName?: string | null
  /** Moved before the server answers; called again with what was there if it refuses. */
  onChange: (audience: Audience, readerIds: string[]) => void
  /** The server has answered, either way: what follows from it may be read again. */
  onSettled: () => void
  /** The same, for who may change it. */
  onEditors?: (editors: Editors, editorIds: string[]) => void
  /** A word beside the menu: published, saved, or why not. */
  onSaid: (said: string) => void
}) {
  const draft = audience === 'author'
  /* The project's people read as the document opens, to whoever may
     change who sees it, so the panel is drawn whole the first time —
     on the way to the button is too late for a quick hand. */
  useEffect(() => {
    if (mayShare) void warmCandidates(projectId).catch(() => {})
  }, [mayShare, projectId])
  const face = draft
    ? W.publish
    : audience === 'project'
      ? W.everyoneOnProject
      : readerIds.length
        ? W.sharedWith(readerIds.length)
        : W.onlyYou
  const look = (
    <>
      {!draft && <Icon name={audience === 'project' ? 'people' : 'lock'} size={14} />}
      <span className="truncate">{face}</span>
    </>
  )
  if (!mayShare) {
    /* A draft is its author's alone, so whoever else sees this sees a
       published one: said, and nothing to open. */
    if (draft) return null
    return (
      <span data-doc-access={audience} className="inline-flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium" style={quiet}>
        {look}
      </span>
    )
  }
  return (
    /* The project's people read ahead on the way to the button, so the
       panel opens with its list rather than growing under the hand. */
    <span
      onPointerEnter={() => void warmCandidates(projectId).catch(() => {})}
      onFocus={() => void warmCandidates(projectId).catch(() => {})}
    >
      <Popover
        shape="bare"
        width={320}
        align="right"
        testId="doc-access"
        said={draft ? W.publish : W.whoCanSee}
        label={
          <span
            data-control
            data-doc-access={audience}
            className="inline-flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium"
            style={draft ? primary : quiet}
          >
            {look}
          </span>
        }
      >
        {(close) => (
          <AccessPanel
            fileId={fileId}
            projectId={projectId}
            authorId={authorId}
            meId={meId}
            audience={audience}
            readerIds={readerIds}
            looseFiles={looseFiles}
            editors={editors}
            editorIds={editorIds}
            mayChooseEditors={mayChooseEditors}
            forAgents={forAgents}
            authorName={authorName ?? null}
            close={close}
            onChange={onChange}
            onSettled={onSettled}
            onEditors={onEditors ?? (() => {})}
            onSaid={onSaid}
          />
        )}
      </Popover>
    </span>
  )
}

function AccessPanel({
  fileId,
  projectId,
  authorId,
  meId,
  audience,
  readerIds,
  looseFiles,
  editors,
  editorIds,
  mayChooseEditors,
  forAgents,
  authorName,
  close,
  onChange,
  onSettled,
  onEditors,
  onSaid,
}: {
  fileId: string
  projectId: string
  authorId: string | undefined
  meId: string
  audience: Audience
  readerIds: string[]
  looseFiles: number
  editors: Editors
  editorIds: string[]
  mayChooseEditors: boolean
  forAgents: boolean
  authorName: string | null
  close: () => void
  onChange: (audience: Audience, readerIds: string[]) => void
  onSettled: () => void
  onEditors: (editors: Editors, editorIds: string[]) => void
  onSaid: (said: string) => void
}) {
  const draft = audience === 'author'
  const [mode, setMode] = useState<'project' | 'chosen'>(audience === 'chosen' ? 'chosen' : 'project')
  const [picked, setPicked] = useState<Set<string>>(() => new Set(readerIds))
  /* Who may change it. One list of people
     for both questions: under Chosen people each row that can see it
     carries its own Can edit, drawn in the row, so nothing moves. */
  const [editMode, setEditMode] = useState<Editors>(editors)
  const [editing, setEditing] = useState<Set<string>>(() => new Set(editorIds))
  /* The project's people and its agents, but not the author: it is
     theirs, not shared with them. An agent says whose it is under its
     name — choosing one hands the document to whoever holds its token. */
  const candidates = useCandidates(projectId, true)
  /* Except an agent that wrote a document for agents: kept to some
     editors, it is not counted as its author and edits only when picked,
     so it is listed with a Can edit of its own — always seeing it, as its
     author does. */
  const agentAuthor = forAgents && candidates.some((p) => p.actor_id === authorId && p.agent)
  const people = candidates.filter((p) => p.actor_id !== authorId || agentAuthor)
  const whose = (p: { agent?: boolean | undefined; connected_by_name?: string | null | undefined }) =>
    p.agent && p.connected_by_name ? W.agentOf(p.connected_by_name) : null
  /* Somebody else narrowing it stays on it, as whoever edits a room stays
     in it — the server keeps them whatever is sent. */
  const locked = meId !== authorId ? meId : undefined

  const save = () => {
    /* Only who the panel lists, so somebody gone from the project — an
       agent left behind when a workspace was put back — cannot make every
       save refused from a box nobody can untick. Until the list has come,
       what was there is sent as it was. */
    const listed = new Set(people.map((p) => p.actor_id))
    const kept = people.length ? [...picked].filter((id) => listed.has(id) && id !== authorId) : [...picked]
    const ids = mode === 'chosen' ? [...new Set([...kept, ...(locked ? [locked] : [])])] : []
    /* Its editors among who will see it, never the author — unless it is
       an agent, which the author always is among. */
    const sees = mode === 'chosen' ? new Set([...ids, ...(authorId ? [authorId] : [])]) : listed
    const editIds =
      editMode === 'chosen' ? [...editing].filter((id) => (id !== authorId || agentAuthor) && (people.length ? sees.has(id) : true)) : []
    const editorsMoved =
      mayChooseEditors && (editMode !== editors || editIds.length !== editorIds.length || editIds.some((id) => !editorIds.includes(id)))
    const was = { audience, readerIds, editors, editorIds }
    close()
    onChange(mode, ids)
    if (editorsMoved) onEditors(editMode, editIds)
    void api<{ audience: Audience; reader_ids: string[] }>(`/files/${fileId}/audience`, {
      method: 'PUT',
      body: JSON.stringify(mode === 'chosen' ? { audience: 'chosen', reader_ids: ids } : { audience: 'project' }),
    })
      .then(async (r) => {
        /* Who sees it first, so whoever is chosen to edit it sees it; and
           the document read again after both (`onSettled`), because a read
           taken between the two would say the old editors. */
        if (editorsMoved) {
          try {
            const e = await api<{ editors: Editors; editor_ids: string[] }>(`/files/${fileId}/editors`, {
              method: 'PUT',
              body: JSON.stringify(editMode === 'chosen' ? { editors: 'chosen', editor_ids: editIds } : { editors: editMode }),
            })
            onEditors(e.editors, e.editor_ids)
          } catch {
            onEditors(was.editors, was.editorIds)
            onChange(r.audience, r.reader_ids)
            onSettled()
            onSaid(W.couldNotSaveEditors)
            return
          }
        }
        onChange(r.audience, r.reader_ids)
        onSettled()
        onSaid(draft ? W.published : W.accessSaved)
      })
      .catch(() => {
        onChange(was.audience, was.readerIds)
        if (editorsMoved) onEditors(was.editors, was.editorIds)
        onSettled()
        onSaid(W.couldNotPublish)
      })
  }

  /* Who sees it as the panel stands: everyone listed, or those ticked. */
  const seesNow = (id: string) => mode === 'project' || picked.has(id) || id === locked || id === authorId
  const canEditPill = (p: { actor_id: string }) => {
    if (editMode !== 'chosen') return null
    const on = editing.has(p.actor_id) && seesNow(p.actor_id)
    const off = !seesNow(p.actor_id)
    return (
      <button
        type="button"
        data-can-edit={p.actor_id}
        aria-pressed={on}
        disabled={off}
        onClick={(e) => {
          /* Inside the row's label: this press is the pill's alone. */
          e.preventDefault()
          e.stopPropagation()
          const next = new Set(editing)
          if (next.has(p.actor_id)) next.delete(p.actor_id)
          else next.add(p.actor_id)
          setEditing(next)
        }}
        className={`flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-medium ${off ? 'opacity-40' : ''}`}
        style={on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : quiet}
      >
        <Icon name={on ? 'check' : 'compose'} size={12} />
        {W.canEdit}
      </button>
    )
  }
  /* What the answer leaves in place, said once under it, always in its
     place: two lines kept for it, so changing the answer moves nothing. */
  const editLine =
    editMode === 'all'
      ? forAgents
        ? W.agentsCanEdit
        : W.anyoneCanEdit
      : agentAuthor
        ? W.agentAuthorPicked
        : forAgents && editors === 'author'
          ? W.forAgentsOnlyAuthor
          : W.alwaysEdit

  return (
    <div data-testid="doc-access-panel" className="flex flex-col">
      <Choice
        said={W.whoCanSee}
        value={mode}
        onPick={setMode}
        testId="doc-audience"
        options={[
          { id: 'project', label: W.wholeProject, testId: 'audience-project' },
          { id: 'chosen', label: W.chosenPeople, testId: 'audience-chosen' },
        ]}
      />
      {mayChooseEditors && (
        <Choice
          said={W.whoCanEdit}
          value={editMode}
          onPick={setEditMode}
          testId="doc-editors"
          options={[
            { id: 'all', label: W.editorsAll },
            { id: 'author', label: meId === authorId || !authorName ? W.editorsOnlyMe : W.editorsOnly(authorName) },
            { id: 'chosen', label: W.chosenPeople },
          ]}
        />
      )}
      {/* Always drawn, so choosing one or the other never changes the
          panel's height. For the whole project it says so: everybody on it
          ticked, the boxes not to be changed; chosen people brings back the
          ones that were picked. The boxes say they cannot be changed
          themselves: an aria-disabled here would say it of every row's Can
          edit as well, which can. */}
      <div data-chosen-people>
        <PeoplePicker
          people={people}
          picked={
            mode === 'chosen' ? (agentAuthor && authorId ? new Set([...picked, authorId]) : picked) : new Set(people.map((p) => p.actor_id))
          }
          onPick={setPicked}
          everyone={mode === 'chosen' ? CHANNELS.pickedOf(people.length, people.length) : W.everyoneOnProject}
          noneIs={W.onlyYou}
          locked={locked}
          disabled={mode !== 'chosen'}
          second={whose}
          aside={mayChooseEditors ? canEditPill : undefined}
        />
      </div>
      {mayChooseEditors && (
        <p data-editors-line className="m-0 min-h-12 px-4 pb-2 text-sm text-ink-3">
          {editLine}
        </p>
      )}
      {/* What narrowing does not take with it: pictures put in before it was
          private stay the project's. Always in its place once there are
          any, so choosing never moves the panel; quiet unless chosen. */}
      {looseFiles > 0 && (
        <p
          data-loose-pictures
          className="m-0 px-4 pb-3 text-sm text-ink-3 transition-opacity"
          style={{ opacity: mode === 'chosen' ? 1 : 0.4 }}
        >
          {W.loosePictures}
        </p>
      )}
      <Hairline inset={16} />
      <div className="flex items-center gap-3 px-4 py-3">
        {draft && <span className="min-w-px flex-1 text-sm text-ink-3">{W.draftOnlyYou}</span>}
        <button
          type="button"
          data-testid="doc-access-save"
          onClick={save}
          className="ml-auto flex h-8 shrink-0 items-center px-4 text-base font-medium"
          style={primary}
        >
          {draft ? W.publish : MORE.save}
        </button>
      </div>
    </div>
  )
}
