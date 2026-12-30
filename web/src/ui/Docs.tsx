import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon, type IconName } from './glyphs.jsx'
import { type Brand, BrandIcon } from './brandIcons.jsx'
import { DocMark, washOf, Dialog, FOLDER_TINT, Hairline, Panel, Popover, notALogin, linkField, usePhone } from './kit.jsx'
import { ago } from './chat/messageRow.jsx'
import { Edge, Lightbox } from './Doc.jsx'
import { fileLinks } from '../data/files.js'
import { readShownIn } from '../data/shownIn.js'
import { downloadDoc } from '../data/download.js'
import { DownloadChoices } from './DownloadChoices.jsx'
import { useFileView } from './FileView.jsx'
import { nearFile } from './FileDetail.jsx'
import { number } from '../data/words.js'
import { DOCS as W } from '../words/docs.js'
import { BYTES } from '../words/bytes.js'
import { DOC_TEMPLATE } from '../words/docTemplates.js'
import { FILE_DETAIL } from '../words/fileDetail.js'
import { type DragKit, DRAGGED_FILE, Grip } from './filesDrag.jsx'
import { Picture } from './pictureMark.jsx'
import { keepHere } from '../data/device.js'

/**
 * A project's Docs, as a list somebody works from — `docs/specs/docs.md`.
 *
 * Pictures show in the list rather than behind a click, a PDF, a table, a
 * Markdown or a Word file opens over the page with a way to save it
 * (`FileView.tsx`), anything uploaded can be saved from its
 * row, a link says where it goes by its mark and its name, and the list
 * narrows by kind.
 */

export type DocRow = {
  id: string
  /** Its number off the project's counter — a folder's is in its address. */
  number?: number | null
  name: string
  kind: 'document' | 'upload' | 'link' | 'folder'
  url: string | null
  folder_id: string | null
  is_document: boolean
  /** Shared to the web. */
  is_public?: boolean
  author_id?: string
  author_name: string
  content_type?: string | null
  size_bytes?: string | number | null
  updated_at?: string
  thumb_url?: string | null
  /** Kept at the head of the list, for everybody on the project. */
  pinned_at?: string | null
  /** Saved as a template. */
  template_at?: string | null
  /** Who it is for. */
  audience?: 'author' | 'chosen' | 'project'
  /** The project's instructions for agents. */
  for_agents?: boolean
  /** Marked and the first of them; false for a skill. */
  for_agents_main?: boolean
  created_at?: string
  /** What a written document wears — `docs/specs/docs.md`, "A document's mark". */
  mark_icon?: string | null
  mark_tint?: number | null
  /** A pinned document's first lines, for its card's page, and its first
      picture's copy for showing, signed for this reader. */
  preview?: { lines: { h: number; t: string }[]; picture: string | null; picture_url?: string | null }
  /* Where it was first put — `docs/specs/docs.md`. */
  origin_type?: 'message' | 'task' | 'post' | 'file' | null
  origin_id?: string | null
  origin_room?: string | null
  origin_room_name?: string | null
  origin_room_channel?: boolean | null
  origin_room_project_slug?: string | null
  origin_task_number?: number | null
  origin_task_title?: string | null
  origin_task_key?: string | null
  origin_post_title?: string | null
  /** The document it was put into, named only to whoever may read it. */
  origin_doc_title?: string | null
  origin_doc_number?: number | null
}

/** Where a file was sent or put, in words — or nothing if it was uploaded here. */
export function originOf(f: DocRow): string | null {
  if (f.origin_type === 'message' && f.origin_room_name) {
    if (f.origin_room_channel === false) return f.origin_room_name
    const own = f.origin_room_name.toLowerCase().replace(/\s+/g, '-')
    return `#${f.origin_room_project_slug ? `${f.origin_room_project_slug}-${own}` : own}`
  }
  if (f.origin_type === 'task' && f.origin_task_title)
    return `${f.origin_task_key ? `${f.origin_task_key}-${f.origin_task_number}` : W.task} ${f.origin_task_title}`
  if (f.origin_type === 'post' && f.origin_post_title) return f.origin_post_title
  if (f.origin_type === 'file' && f.origin_doc_title) return f.origin_doc_title
  return null
}

/**
 * The four types Files' Type filter narrows to, Docs first.
 * A folder is of none of them.
 */
export type DocsFilter = 'docs' | 'images' | 'uploads' | 'links'
/** Whose rows: everybody's, the reader's own, or everybody else's. */
export type DocsWhose = 'recent' | 'mine' | 'shared'
/**
 * Which files: what was added to Files itself, or every file, the ones put
 * into chats, tasks, announcements and documents too.
 */
export type DocsSource = 'files' | 'all'

/**
 * Whether a row is one the choice of files keeps — the server's narrowing,
 * for rows drawn before it has answered: an upload first put somewhere
 * else, and filed in no folder since, is only under All files.
 */
export function sourceFits(f: DocRow, source: DocsSource): boolean {
  return source === 'all' || !f.origin_type || f.kind !== 'upload' || Boolean(f.folder_id)
}

export const isImage = (f: DocRow) => f.kind === 'upload' && (f.content_type ?? '').startsWith('image/')
export const isPdf = (f: DocRow) => f.kind === 'upload' && f.content_type === 'application/pdf'

export function fits(f: DocRow, filter: DocsFilter): boolean {
  if (filter === 'docs') return f.kind === 'document'
  if (filter === 'images') return isImage(f)
  if (filter === 'uploads') return f.kind === 'upload' && !isImage(f)
  return f.kind === 'link'
}

/**
 * Files' place from the address — `deleted` for Recently Deleted, or one
 * of the kinds' old addresses, which the screen settles on `?type=` — or
 * null for anything else.
 */
export function placeOf(kind: string | null | undefined): DocsFilter | 'deleted' | null {
  return kind === 'docs' || kind === 'images' || kind === 'uploads' || kind === 'links' || kind === 'deleted' ? kind : null
}

/** The folder the address names — `/files/folder/12`, said as `folder:12` — or null. */
export function folderAt(kind: string | null | undefined): number | null {
  const m = /^folder:(\d+)$/.exec(kind ?? '')
  return m ? Number(m[1]) : null
}

export { DRAGGED_FILE }

/** Whether a row is one this reader's choice of whose keeps. */
export function whoseFits(f: DocRow, whose: DocsWhose, meId: string): boolean {
  if (whose === 'recent') return true
  if (f.id.startsWith('pending:')) return whose === 'mine'
  return whose === 'mine' ? f.author_id === meId : f.author_id !== meId
}

/** The kind a file just given belongs under, so it is seen where it lands. */
export function kindOf(f: { kind: DocRow['kind']; content_type?: string | null | undefined }): DocsFilter {
  if (f.kind === 'link') return 'links'
  if (f.kind === 'upload') return (f.content_type ?? '').startsWith('image/') ? 'images' : 'uploads'
  return 'docs'
}

/**
 * Pins first, the latest pin at the top; then the most recently changed —
 * Recent is "what moved last", which is what somebody comes back for.
 */
export function byRecent(a: DocRow, b: DocRow): number {
  const pin = (b.pinned_at ?? '').localeCompare(a.pinned_at ?? '')
  if (pin) return pin
  /* A row still on its way has no date yet and is the newest there is:
     sorted last, it stood at the foot and jumped to the head under the
     pointer when the server answered. */
  /* Rows of one millisecond tie here and keep the order the server paged
     them in, the sort being stable — the server's is to the microsecond,
     and then the id. */
  return (b.updated_at ?? b.created_at ?? '\uffff').localeCompare(a.updated_at ?? a.created_at ?? '\uffff')
}

/*
 * Whose, kept on this machine as the last one chosen — a view of the list,
 * like a board's narrowed columns (`tasks/view.tsx`), not a thing a team
 * has one answer to. Under the reader's id, so two people on one browser
 * keep their own. The type is the address's (`?type=`) and is not kept:
 * `/files` is the top level, a place rather than a default.
 */
const WHOSE_KEY = (me: string) => `docs-whose:${me}`
/* Added to Files or All files, kept the same way and for the same reason:
   a way of looking, which a link should not arrive narrowed by. */
const SOURCE_KEY = (me: string) => `docs-source:${me}`
export function readDocsView(me: string): { whose: DocsWhose; source: DocsSource } {
  let whose: DocsWhose = 'recent'
  let source: DocsSource = 'files'
  try {
    const w = localStorage.getItem(WHOSE_KEY(me))
    if (w === 'mine' || w === 'shared') whose = w
    if (localStorage.getItem(SOURCE_KEY(me)) === 'all') source = 'all'
  } catch {
    // Private window, blocked storage: everybody's, added to Files.
  }
  return { whose, source }
}
export function keepDocsView(me: string, view: { whose?: DocsWhose; source?: DocsSource }): void {
  try {
    if (view.whose) keepHere(WHOSE_KEY(me), view.whose)
    if (view.source) keepHere(SOURCE_KEY(me), view.source)
  } catch {
    // Kept for this visit only.
  }
}

/**
 * Whether a row says these words: its name, a link's address, who put it
 * there, and where it was sent from. Every row is already on the screen, so
 * this narrows it there — `docs/specs/find.md`.
 */
export function says(f: DocRow, words: string): boolean {
  const w = words.trim().toLowerCase()
  if (!w) return true
  return [f.name, f.url, f.author_name, originOf(f)].some((s) => (s ?? '').toLowerCase().includes(w))
}

/** Each type's word and glyph, in the order the menu lists them. */
const TYPES: { key: DocsFilter; label: string; icon: IconName }[] = [
  { key: 'docs', label: W.docs, icon: 'doc' },
  { key: 'images', label: W.images, icon: 'image' },
  { key: 'uploads', label: W.uploads, icon: 'clip' },
  { key: 'links', label: W.links, icon: 'link' },
]
const OWNERS: { key: DocsWhose; label: string; icon: IconName }[] = [
  { key: 'recent', label: W.recent, icon: 'clock' },
  { key: 'mine', label: W.mine, icon: 'person' },
  { key: 'shared', label: W.sharedWithMe, icon: 'people' },
]
const SOURCES: { key: DocsSource; label: string; icon: IconName }[] = [
  { key: 'files', label: W.addedToFiles, icon: 'folder' },
  { key: 'all', label: W.allFiles, icon: 'clip' },
]

/** One row of a filter's menu: its glyph, its word, a check when it is the one chosen. */
function Pick({
  icon,
  label,
  on,
  attrs,
  onPick,
}: {
  icon: IconName
  label: string
  on: boolean
  attrs: Record<string, string>
  onPick: () => void
}) {
  return (
    <button
      role="menuitemradio"
      aria-checked={on}
      data-row
      {...attrs}
      onClick={onPick}
      className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
      style={{ height: 'var(--row-h)' }}
    >
      <Icon name={icon} size={16} className="text-ink-2" />
      <span className="min-w-px flex-1 truncate">{label}</span>
      <span className="flex w-4 shrink-0 justify-center text-accent">{on && <Icon name="check" size={14} />}</span>
    </button>
  )
}

/**
 * A filter as a chip — Drive's and Dropbox's. Unset, it says what it is and
 * opens its menu; set, it is filled with the accent and says the choice, and
 * the × at its end clears it. Every word it can say is in one cell with only
 * the one in use seen, and the chevron and the × share one slot, so the chip
 * is the same width whatever is chosen and the row never moves.
 */
function Chip({
  testId,
  said,
  words,
  now,
  set,
  onClear,
  clearSaid,
  attrs,
  children,
}: {
  testId: string
  said: string
  /** Every word the face can say, so it is as wide as the widest. */
  words: string[]
  now: string
  set: boolean
  onClear: () => void
  clearSaid: string
  attrs: Record<string, string>
  children: (close: () => void) => React.ReactNode
}) {
  return (
    <span className="relative flex shrink-0">
      <Popover
        shape="bare"
        width={232}
        sheet={false}
        testId={testId}
        said={said}
        label={
          <span
            data-control
            data-chip-set={set || undefined}
            {...attrs}
            className={`flex h-8 items-center gap-2 rounded-full pr-2 pl-3 text-base ${set ? 'bg-accent-soft text-accent' : 'bg-track text-ink'}`}
          >
            <span className="grid text-left">
              {words.map((w) => (
                <span key={w} aria-hidden={w !== now} className={`[grid-area:1/1] whitespace-nowrap ${w === now ? '' : 'invisible'}`}>
                  {w}
                </span>
              ))}
            </span>
            {/* The chevron's slot, which the × takes when the chip is set. */}
            <span className="flex size-4 items-center justify-center">
              {!set && <Icon name="chevron" size={10} className="text-ink-3" />}
            </span>
          </span>
        }
      >
        {children}
      </Popover>
      {set && (
        <button
          type="button"
          data-testid={`${testId}-clear`}
          aria-label={clearSaid}
          title={clearSaid}
          onClick={onClear}
          className="absolute top-0 right-0 flex size-8 items-center justify-center rounded-full text-accent"
        >
          <Icon name="close" size={12} />
        </button>
      )}
    </span>
  )
}

/**
 * Files' filters, on its bar left of the magnifier.
 * Type and whose as chips, and Recently Deleted at the foot of the whose
 * menu under a hairline — a place, kept apart from the ways of looking by
 * the line (the author's, 2 December 2026). Then which files: added to
 * Files, or all of them, not offered inside a folder. On a phone
 * the chips fold into one Filter button and a sheet that ends the same way.
 */
export function FilesFilters({
  type,
  onType,
  whose,
  onWhose,
  source,
  onSource,
  onBin,
  nearBin,
}: {
  type: DocsFilter | null
  onType: (t: DocsFilter | null) => void
  whose: DocsWhose
  onWhose: (w: DocsWhose) => void
  /** Added to Files or all; absent where the chip is not offered — a folder. */
  source?: DocsSource | undefined
  onSource?: ((s: DocsSource) => void) | undefined
  /** Opening Recently Deleted; absent for somebody who can delete nothing. */
  onBin?: (() => void) | undefined
  /** The hand is on its door: read it ahead, so it opens whole. */
  nearBin?: (() => void) | undefined
}) {
  const phone = usePhone()
  /*
   * Three chips are wider than two, and the bar beside a project's column
   * on a laptop, or in a longer language, may not hold them with the name
   * and the magnifier. Measured, not guessed: the chips' own width against
   * what the bar has left, and folded into the phone's one Filter button
   * when they do not fit — before the frame is painted, so nothing is seen
   * to jump. The chips stay drawn, unseen, to be measured, so folding never
   * changes the answer and the bar cannot flicker between the two.
   */
  const chips = useRef<HTMLDivElement>(null)
  const [squeezed, setSqueezed] = useState(false)
  const measured = !phone && Boolean(onSource)
  useLayoutEffect(() => {
    const row = chips.current
    const mine = row?.parentElement
    const bar = mine?.parentElement
    if (!measured || !row || !mine || !bar) return
    const check = () => {
      const look = getComputedStyle(bar)
      const others = [...bar.children].filter((c) => c !== mine && c instanceof HTMLElement && c.offsetParent !== null) as HTMLElement[]
      const gap = Number.parseFloat(look.columnGap) || 0
      const room =
        bar.clientWidth -
        (Number.parseFloat(look.paddingLeft) || 0) -
        (Number.parseFloat(look.paddingRight) || 0) -
        others.reduce((sum, c) => sum + Math.max(c.offsetWidth, c.scrollWidth), 0) -
        gap * others.length
      const fold = row.scrollWidth > room
      flushSync(() => setSqueezed(fold))
    }
    check()
    const seen = new ResizeObserver(check)
    seen.observe(bar)
    seen.observe(row)
    /* The name and the magnifier too: the field opening takes room. */
    for (const c of bar.children) if (c !== mine) seen.observe(c)
    return () => seen.disconnect()
  }, [measured])
  const typeNow = TYPES.find((t) => t.key === type) ?? null
  const ownerNow = OWNERS.find((o) => o.key === whose) ?? OWNERS[0]!
  const sourceNow = SOURCES.find((o) => o.key === source) ?? SOURCES[0]!
  const sourceMenu = (close: () => void) =>
    SOURCES.map((o) => (
      <Pick
        key={o.key}
        icon={o.icon}
        label={o.label}
        on={o.key === sourceNow.key}
        attrs={{ 'data-files-source': o.key }}
        onPick={() => {
          close()
          onSource?.(o.key)
        }}
      />
    ))
  const typeMenu = (close: () => void) => (
    <>
      <Pick
        icon="sliders"
        label={W.allTypes}
        on={type === null}
        attrs={{ 'data-files-type': 'all' }}
        onPick={() => {
          close()
          onType(null)
        }}
      />
      {TYPES.map((t) => (
        <Pick
          key={t.key}
          icon={t.icon}
          label={t.label}
          on={type === t.key}
          attrs={{ 'data-files-type': t.key }}
          onPick={() => {
            close()
            onType(t.key)
          }}
        />
      ))}
    </>
  )
  const whoseMenu = (close: () => void) =>
    OWNERS.map((o) => (
      <Pick
        key={o.key}
        icon={o.icon}
        label={o.label}
        on={o.key === whose}
        attrs={{ 'data-docs-whose': o.key }}
        onPick={() => {
          close()
          onWhose(o.key)
        }}
      />
    ))

  /* The bin's door, under a hairline at the foot of a menu: read ahead
     while the hand is on it, so it opens whole. */
  const binEntry = (close: () => void) =>
    onBin && (
      <>
        <span aria-hidden className="mx-4 my-2 block h-px bg-line" />
        <div role="menu" data-menu>
          <button
            role="menuitem"
            data-row
            data-testid="open-bin"
            onClick={() => {
              close()
              onBin()
            }}
            onPointerEnter={nearBin}
            onFocus={nearBin}
            className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
            style={{ height: 'var(--row-h)' }}
          >
            <Icon name="trash" size={16} className="text-ink-2" />
            {W.recentlyDeleted}
          </button>
        </div>
      </>
    )

  /* One button, the sheet holding both questions and the bin: two chips
     with their words and the bin's door do not fit 343 points. */
  const count = (type ? 1 : 0) + (whose !== 'recent' ? 1 : 0) + (onSource && source === 'all' ? 1 : 0)
  const oneButton = (
    <Popover
      shape="bare"
      fit
      testId="files-filter"
      said={W.filters}
      label={
        <span
          data-control
          data-chip-set={count > 0 || undefined}
          className={`flex h-8 items-center gap-2 rounded-full px-3 text-base ${count ? 'bg-accent-soft text-accent' : 'bg-track text-ink'}`}
        >
          <Icon name="sliders" size={16} />
          {W.filter}
          {count > 0 && <span className="tabular-nums">{`· ${count}`}</span>}
        </span>
      }
    >
      {(close) => (
        <div data-testid="files-filter-sheet" className="flex flex-col pb-4">
          <span className="px-4 pt-2 pb-1 text-sm text-ink-3">{W.type}</span>
          <div role="menu" data-menu>
            {typeMenu(close)}
          </div>
          <span aria-hidden className="mx-4 my-2 block h-px bg-line" />
          <span className="px-4 pt-2 pb-1 text-sm text-ink-3">{W.whose}</span>
          <div role="menu" data-menu>
            {whoseMenu(close)}
          </div>
          {onSource && (
            <>
              <span aria-hidden className="mx-4 my-2 block h-px bg-line" />
              <span className="px-4 pt-2 pb-1 text-sm text-ink-3">{W.show}</span>
              <div role="menu" data-menu>
                {sourceMenu(close)}
              </div>
            </>
          )}
          {binEntry(close)}
        </div>
      )}
    </Popover>
  )
  if (phone)
    return (
      <div data-testid="docs-filter" className="flex shrink-0 items-center gap-2">
        {oneButton}
      </div>
    )

  const row = (
    /*
     * One row: the chips. `shrink-0`: in a
     * column that scrolls, a row that may shrink gives its height up to the
     * list under it. Folded, it stays unseen and takes no room, to be
     * measured.
     */
    <div
      ref={chips}
      aria-hidden={(measured && squeezed) || undefined}
      inert={(measured && squeezed) || undefined}
      className={`flex shrink-0 items-center gap-2 ${measured && squeezed ? 'invisible absolute top-0 right-0' : ''}`}
    >
      <Chip
        testId="files-type"
        said={typeNow ? `${W.type}: ${typeNow.label}` : W.type}
        words={[W.type, ...TYPES.map((t) => t.label)]}
        now={typeNow?.label ?? W.type}
        set={type !== null}
        onClear={() => onType(null)}
        clearSaid={W.clearType}
        attrs={{ 'data-type': type ?? 'all' }}
      >
        {(close) => (
          <div role="menu" data-menu className="py-1">
            {typeMenu(close)}
          </div>
        )}
      </Chip>
      <Chip
        testId="docs-whose"
        said={`${W.whose}: ${ownerNow.label}`}
        words={OWNERS.map((o) => o.label)}
        now={ownerNow.label}
        set={whose !== 'recent'}
        onClear={() => onWhose('recent')}
        clearSaid={W.clearWhose}
        attrs={{ 'data-whose': whose }}
      >
        {(close) => (
          <div className="py-1">
            <div role="menu" data-menu>
              {whoseMenu(close)}
            </div>
            {binEntry(close)}
          </div>
        )}
      </Chip>
      {onSource && (
        <Chip
          testId="files-source"
          said={`${W.show}: ${sourceNow.label}`}
          words={SOURCES.map((o) => o.label)}
          now={sourceNow.label}
          set={sourceNow.key === 'all'}
          onClear={() => onSource('files')}
          clearSaid={W.clearSource}
          attrs={{ 'data-source': sourceNow.key }}
        >
          {(close) => (
            <div role="menu" data-menu className="py-1">
              {sourceMenu(close)}
            </div>
          )}
        </Chip>
      )}
    </div>
  )
  return (
    <div data-testid="docs-filter" className="relative flex shrink-0 items-center gap-2">
      {row}
      {measured && squeezed && oneButton}
    </div>
  )
}

/* ------------------------------------------------------------------ links */

/** `brand` is the place's own icon (`brandIcons.tsx`), drawn in its own
    colours where a file has its type's; without one the row has the link's
    glyph. */
type Where = { label: string; name: string; brand?: Brand }

/**
 * Where a link goes, read from its address — the mark a person knows the
 * place by, and a name better than the host. Google's three editors, Figma,
 * GitHub, Notion and the rest; anything else is its host.
 */
export function linkInfo(raw: string): Where {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return { label: W.link, name: raw }
  }
  const host = u.hostname.replace(/^www\./, '')
  const parts = u.pathname.split('/').filter(Boolean)
  /* A malformed escape in somebody's link is that link's problem, not the
     Docs tab's: read as written rather than thrown. */
  const decoded = (s: string) => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  }
  const words = (s: string | undefined) =>
    s
      ? decoded(s)
          .replace(/[-_+]+/g, ' ')
          .trim()
      : ''
  if (host === 'docs.google.com') {
    if (parts[0] === 'spreadsheets') return { label: 'Google Sheets', name: 'Google Sheet', brand: 'googleSheets' }
    if (parts[0] === 'presentation') return { label: 'Google Slides', name: 'Google Slides', brand: 'googleSlides' }
    if (parts[0] === 'forms') return { label: 'Google Forms', name: 'Google Form', brand: 'googleForms' }
    return { label: 'Google Docs', name: 'Google Doc', brand: 'googleDocs' }
  }
  if (host === 'drive.google.com') return { label: 'Google Drive', name: 'Google Drive', brand: 'googleDrive' }
  if (host.endsWith('figma.com')) {
    const name = words(parts[2]) || W.figmaFile
    return { label: 'Figma', name, brand: 'figma' }
  }
  if (host === 'github.com') {
    const [owner, repo, what, n] = parts
    const name = repo ? `${owner}/${repo}${(what === 'pull' || what === 'issues') && n ? ` #${n}` : ''}` : owner || 'GitHub'
    return { label: 'GitHub', name, brand: 'github' }
  }
  if (host.endsWith('notion.so') || host.endsWith('notion.site')) {
    const last = words(parts.at(-1))?.replace(/\s[0-9a-f]{32}$/i, '')
    return { label: 'Notion', name: last || W.notionPage, brand: 'notion' }
  }
  if (host.endsWith('linear.app')) return { label: 'Linear', name: words(parts.at(-1)) || 'Linear', brand: 'linear' }
  if (host.endsWith('loom.com')) return { label: 'Loom', name: W.loomVideo, brand: 'loom' }
  if (host === 'youtube.com' || host === 'youtu.be') return { label: 'YouTube', name: W.youtubeVideo, brand: 'youtube' }
  if (host.endsWith('miro.com')) return { label: 'Miro', name: W.miroBoard, brand: 'miro' }
  if (host.endsWith('trello.com')) return { label: 'Trello', name: words(parts.at(-1)) || 'Trello', brand: 'trello' }
  if (host.endsWith('dropbox.com')) return { label: 'Dropbox', name: 'Dropbox', brand: 'dropbox' }
  if (host.endsWith('airtable.com')) return { label: 'Airtable', name: 'Airtable', brand: 'airtable' }
  /* Not the host's first letter: "P" for plausible.example.com is a letter
     nobody knows that place by, and in a grey tile it read as a broken
     picture. A link's glyph says what the row is; the host is under it. */
  return { label: W.link, name: host }
}

/* ------------------------------------------------------------------ rows */

export const KIND_TINT: Record<string, string> = {
  document: 'var(--accent)',
  upload: 'var(--n-6)',
  folder: FOLDER_TINT,
}
export const KIND_ICON: Record<string, IconName> = { document: 'doc', upload: 'clip', folder: 'folder' }

/** A PDF's red, the one a reader's own icon has. */
export const PDF_TINT = '#e5483f'

/** A file's tile: its glyph in its colour on a wash of it, as a document's
    and a project's marks are — `washOf` in `kit/marks.tsx`. */
export const tileOf = (colour: string): React.CSSProperties => ({
  background: washOf(colour),
  borderRadius: 'var(--r-row)',
  color: colour,
})

function sized(b: string | number | null | undefined): string {
  const n = Number(b ?? 0)
  if (!n) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} ${BYTES.units[1]}`
  return `${number(n / 1024 / 1024, { min: 1, max: 1, grouping: false })} ${BYTES.units[2]}`
}

export function what(f: DocRow): string {
  if (f.kind === 'folder') return W.folder
  if (f.kind === 'document') return W.document
  if (f.kind === 'link') return f.url ? linkInfo(f.url).label : W.link
  if (isPdf(f)) return ['PDF', sized(f.size_bytes)].filter(Boolean).join(' · ')
  if (isImage(f)) return [W.image, sized(f.size_bytes)].filter(Boolean).join(' · ')
  return [W.file, sized(f.size_bytes)].filter(Boolean).join(' · ')
}

/** Saving a file from its row: the same signed link, asked to be a download. */
async function save(f: DocRow) {
  const { url } = await fileLinks(f.id)
  const a = document.createElement('a')
  a.href = `${url}&download=1&name=${encodeURIComponent(f.name)}`
  a.download = f.name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/**
 * One of the three places at a row's end — the pin, the download, the ⋯ —
 * held whether or not the row has what goes in it, so every pin stands
 * over every other: A press on what is in it is not a press on the row — its
 * menu is drawn elsewhere in the page and still bubbles here in React's
 * tree; a press on an empty one is, and on a mark that is only a mark.
 */
export function Slot({ children, mark = false }: { children?: React.ReactNode; mark?: boolean }) {
  return (
    <span
      data-slot
      className="flex size-8 shrink-0 items-center justify-center"
      onClick={children && !mark ? (e) => e.stopPropagation() : undefined}
    >
      {children}
    </span>
  )
}

/** A written document's download, in the slot an upload's is: the three, in a small menu. */
function DocDownload({ f }: { f: DocRow }) {
  return (
    <Popover
      shape="bare"
      width={200}
      align="right"
      sheet={false}
      testId="file-download"
      said={W.downloadName(f.name)}
      label={
        <span className="flex size-8 items-center justify-center rounded-full text-ink-2 opacity-0 transition-opacity duration-150 ease-out mouse:hover:bg-[var(--hover)] on-group-hover:opacity-100 group-focus-within:opacity-100 in-[[aria-expanded=true]]:opacity-100 max-[1023px]:opacity-100">
          <Icon name="download" size={16} />
        </span>
      }
    >
      {(close) => (
        <DownloadChoices
          onPick={(format) => {
            close()
            /* As an upload's download: a refusal leaves nothing saved. */
            void downloadDoc({ id: f.id, name: f.name }, format).catch(() => {})
          }}
        />
      )}
    </Popover>
  )
}

export function DocsRows({
  rows,
  grid = false,
  thumbs,
  onOpen,
  onFolder,
  onPin: pinIt,
  onOrigin,
  mayDelete,
  onDelete,
  onMove,
  mayMove,
  folderName,
  folderRows = [],
  folders = [],
  drag,
}: {
  rows: DocRow[]
  /** The place's folders, drawn as the list's first rows. */
  folderRows?: React.ReactNode[]
  /** The folders those rows draw, in their order: a pin on one moves it, as a file's does. */
  folders?: DocRow[]
  /** Picking a row up, for whoever may move it. */
  drag?:
    | {
        kit: DragKit
        begin: (f: DocRow, e: React.DragEvent) => void
        end: () => void
      }
    | undefined
  /** Pictures drawn large, three to a row — the Images type. */
  grid?: boolean
  /** Every listed picture's signed copy for showing, by id: what a pinned
      document's page draws its first picture from. */
  thumbs?: Map<string, string> | undefined
  /** A document or a file with no viewer of its own: its page. */
  onOpen: (id: string) => void
  onFolder: (id: string) => void
  /** Pin it to the head of the list, or let it go; absent for a reader. */
  onPin?: ((id: string, pinned: boolean) => void) | undefined
  /** Where a file was sent, opened. */
  onOrigin?: ((f: DocRow) => void) | undefined
  /** Whether this row is the reader's to delete, and deleting it.
      A row with neither has no menu. */
  mayDelete?: ((f: DocRow) => boolean) | undefined
  onDelete?: ((f: DocRow) => void) | undefined
  /** Moving it into a folder, for whoever may. The
      row is dragged onto a folder's tile as well. */
  onMove?: ((f: DocRow) => void) | undefined
  /** Whether this row is the reader's to move: theirs, or anybody's when they may edit it. */
  mayMove?: ((f: DocRow) => boolean) | undefined
  /** The name of the folder a row is filed in, said under its own; null at
      the top level, or inside the folder the list is. */
  folderName?: ((id: string | null) => string | null) | undefined
}) {
  const pictures = useMemo(() => rows.filter(isImage), [rows])
  const [looking, setLooking] = useState<{ at: number; url: string; quick: string | null } | null>(null)
  /* A PDF, a table, a Markdown or a Word file, over the page. */
  const files = useFileView()

  async function show(at: number) {
    const f = pictures[at]
    if (!f) return
    /* Paging an open lightbox turns the page at once, on the tile's copy
       already on the screen, and the original comes in over it: waiting
       for its signed link first left the last picture standing after the
       press. */
    if (looking && f.thumb_url) setLooking({ at, url: f.thumb_url, quick: f.thumb_url })
    const links = await fileLinks(f.id).catch(() => null)
    if (links) setLooking((now) => (now && now.at !== at ? now : { at, url: links.url, quick: links.display ?? f.thumb_url ?? null }))
  }

  async function press(f: DocRow) {
    if (f.kind === 'folder') return onFolder(f.id)
    if (f.kind === 'link' && f.url) return void window.open(f.url, '_blank', 'noopener')
    if (isImage(f)) return void show(pictures.indexOf(f))
    if (f.kind === 'upload' && files.open({ id: f.id, name: f.name, size: Number(f.size_bytes) || null, type: f.content_type ?? null }))
      return
    onOpen(f.id)
  }

  /* Only a written document is drawn as a page at the head: it has a page
     to show. A pinned link, upload or picture stays a row, first in the
     list — a page with a link's name and nothing under it was a blank
     sheet standing for an address. */
  const pinned = rows.filter((f) => f.pinned_at && f.kind === 'document')
  const rest = [...rows.filter((f) => f.pinned_at && f.kind !== 'document'), ...rows.filter((f) => !f.pinned_at)]
  const panel = (items: DocRow[]) => (
    <Panel className="shrink-0">
      {/* The place's folders first, by name — one list, as Drive's. */}
      {folderRows.map((row, i) => (
        <div key={i} className="contents">
          {i > 0 && <Hairline inset={68} />}
          {row}
        </div>
      ))}
      {items.map((f, i) => {
        const where = f.kind === 'link' && f.url ? linkInfo(f.url) : null
        const movable = Boolean(onMove && (mayMove?.(f) ?? true)) && !f.id.startsWith('pending:')
        return (
          <div key={f.id} className="contents">
            {(i > 0 || folderRows.length > 0) && <Hairline inset={68} />}
            {/* The whole row opens it, as a task's row does: it lights end
                  to end under the pointer, and a lit row that answered only
                  a press on its name was a row that "often did not open".
                  Read ahead while the hand is on it, so a document opens on
                  its words. */}
            <div
              data-file
              data-file-id={f.id}
              data-kind={f.kind}
              data-row
              /* Carried onto a folder's row or a step of the path, for
                 whoever may move it. */
              draggable={movable && Boolean(drag)}
              data-dragging={drag?.kit.held?.row?.id === f.id || undefined}
              onDragStart={(e) => drag?.begin(f, e)}
              onDragEnd={() => drag?.end()}
              onPointerEnter={() => f.kind === 'document' && nearFile(f.id)}
              onPointerDown={() => f.kind === 'document' && nearFile(f.id)}
              onClick={(e) => {
                if ((e.target as Element).closest('button,a,input,select')) return
                void press(f)
              }}
              className="group relative flex cursor-pointer items-center gap-3 px-3 py-2"
            >
              {movable && drag && <Grip />}
              {/* The picture itself where there is one; the place's mark
                    for a link; the kind's mark for the rest. */}
              {isImage(f) && f.thumb_url ? (
                <button
                  onClick={() => void press(f)}
                  aria-label={W.open(f.name)}
                  className="relative size-12 shrink-0 overflow-hidden bg-sunken"
                  style={{ borderRadius: 'var(--r-row)' }}
                >
                  <span className="absolute inset-0 flex items-center justify-center text-ink-3">
                    <Icon name="upload" size={18} />
                  </span>
                  {/* Bytes that are not there — a disk a rebuilt
                      environment wiped — draw the picture's mark rather
                      than the browser's broken frame; a link that ran out
                      is tried again with the next one — `Picture`. */}
                  <Picture
                    data-file-thumb
                    src={f.thumb_url}
                    /* Only the rows on the screen: a long list of pictures
                       decoded at once is what a phone runs out of memory on. */
                    loading="lazy"
                    decoding="async"
                    className="relative size-full object-cover"
                  />
                </button>
              ) : where?.brand ? (
                /* The place's own icon, in its colours, on nothing — as a
                   file type's icon stands — in the slot a tile has. */
                <span className="flex size-12 shrink-0 items-center justify-center">
                  <BrandIcon brand={where.brand} size={32} />
                </span>
              ) : f.kind === 'document' ? (
                <DocMark icon={f.mark_icon ?? null} tint={f.mark_tint ?? null} size={48} />
              ) : (
                <span
                  className="flex size-12 shrink-0 items-center justify-center text-base font-semibold"
                  style={tileOf(where ? 'var(--n-6)' : isPdf(f) ? PDF_TINT : (KIND_TINT[f.kind] ?? 'var(--n-6)'))}
                >
                  {where ? <Icon name="link" size={20} /> : isPdf(f) ? 'PDF' : <Icon name={KIND_ICON[f.kind] ?? 'doc'} size={20} />}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left">
                <button data-open-file onClick={() => void press(f)} className="w-full truncate text-left text-base text-ink">
                  {f.kind === 'folder' ? `${f.name}/` : f.name}
                  {/* Shared to the web, said where it is listed, so nobody
                        shares one and forgets. */}
                  {f.is_public && (
                    <span data-file-public title={W.shared} className="ml-2 inline-flex translate-y-[2px] text-accent">
                      <Icon name="globe" size={14} />
                    </span>
                  )}
                  {/* Kept from the project — chosen people, or nobody yet:
                        said where it is listed, so its author can tell at a
                        glance what nobody else sees. */}
                  {f.audience === 'chosen' && (
                    <span data-file-chosen title={FILE_DETAIL.chosenPeople} className="ml-2 inline-flex translate-y-[2px] text-ink-3">
                      <Icon name="lock" size={14} />
                    </span>
                  )}
                  {f.audience === 'author' && (
                    <span data-file-draft className="ml-2 text-sm text-ink-3">
                      {FILE_DETAIL.draft}
                    </span>
                  )}
                </button>
                <span className="flex w-full min-w-0 items-center gap-1 text-sm text-ink-2">
                  <span className="shrink-0">
                    {/* A written document is a document — the row says who and
                        when instead; an upload keeps what it is and its size. */}
                    {f.kind === 'document'
                      ? [f.author_name, f.updated_at ? W.updated(ago(f.updated_at)) : what(f)].filter(Boolean).join(' · ')
                      : what(f)}
                    {/* On a phone, where it came from says more than who:
                        the author steps aside for it. */}
                    {f.kind !== 'document' && f.author_name && f.kind !== 'folder' && (
                      <span className={originOf(f) ? 'max-[639px]:hidden' : undefined}>{` · ${f.author_name}`}</span>
                    )}
                    {f.template_at ? <span data-file-template>{` · ${DOC_TEMPLATE.template}`}</span> : null}
                    {f.for_agents ? (
                      <span
                        data-file-for-agents
                      >{` · ${f.for_agents_main === false ? FILE_DETAIL.agentSkill : FILE_DETAIL.forAgents}`}</span>
                    ) : null}
                  </span>
                  {/* Where it was sent or put, and the way back there — a
                        screenshot is about the conversation it was in. */}
                  {/* Where it is filed, and the way there. */}
                  {folderName?.(f.folder_id) && (
                    <>
                      <span className="shrink-0">{W.in}</span>
                      <button
                        data-file-folder
                        onClick={() => f.folder_id && onFolder(f.folder_id)}
                        className="flex min-w-0 shrink items-center gap-1 truncate text-left underline-offset-2 hover:underline"
                      >
                        <Icon name="folder" size={12} className="shrink-0" />
                        <span className="truncate">{folderName(f.folder_id)}</span>
                      </button>
                    </>
                  )}
                  {originOf(f) && (
                    <>
                      <span className="shrink-0">{W.in}</span>
                      <button
                        data-file-origin={f.origin_type ?? ''}
                        onClick={() => onOrigin?.(f)}
                        className="min-w-0 truncate text-left underline-offset-2 hover:underline"
                      >
                        {originOf(f)}
                      </button>
                    </>
                  )}
                </span>
              </span>
              {/* Three slots, the same on every row, each held whether or
                  not the row has what goes in it: the pin, the download,
                  the menu. */}
              <Slot>
                {onPin && !f.id.startsWith('pending:') && (
                  <button
                    data-testid="file-pin"
                    aria-pressed={Boolean(f.pinned_at)}
                    aria-label={f.pinned_at ? W.unpinName(f.name) : W.pinName(f.name)}
                    title={f.pinned_at ? W.unpin : W.pinToTop}
                    onClick={() => onPin(f.id, !f.pinned_at)}
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full mouse:hover:bg-[var(--hover)] ${
                      f.pinned_at ? '' : 'opacity-0 on-group-hover:opacity-100 focus-visible:opacity-100 max-[1023px]:opacity-100'
                    }`}
                    style={{ color: 'var(--ink-3)' }}
                  >
                    <Icon name="pin" size={16} />
                  </button>
                )}
              </Slot>
              <Slot mark={f.kind === 'link'}>
                {f.kind === 'upload' ? (
                  <button
                    data-testid="file-save"
                    aria-label={W.downloadName(f.name)}
                    title={W.download}
                    onClick={() => void save(f)}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full opacity-0 transition-opacity duration-150 ease-out on-group-hover:opacity-100 focus-visible:opacity-100 max-[1023px]:opacity-100 mouse:hover:bg-[var(--hover)] text-ink-2"
                  >
                    <Icon name="download" size={16} />
                  </button>
                ) : f.kind === 'document' && !f.id.startsWith('pending:') ? (
                  <DocDownload f={f} />
                ) : f.kind === 'link' ? (
                  /* A link has nothing to save: its mark, that it leaves, stands here. */
                  <Icon name="link" size={14} className="text-ink-3" />
                ) : null}
              </Slot>
              {/* What else can be done to it, in a menu at the end. A row
                  that is not the reader's to change has none — the slot is
                  still held so the rows line up. */}
              <Slot>
                {/* Not on a row still on its way: it is drawn again under
                      its real id when the server answers, and a menu opened
                      on it in between shut under the pointer. */}
                {onDelete &&
                  !f.id.startsWith('pending:') &&
                  (mayDelete?.(f) || f.kind === 'link' || (onMove && (mayMove?.(f) ?? true))) && (
                    <Popover
                      shape="bare"
                      width={232}
                      align="right"
                      sheet={false}
                      testId="file-row-menu"
                      said={W.moreFor(f.name)}
                      label={
                        <span className="flex size-8 items-center justify-center rounded-full text-ink-3 opacity-0 mouse:hover:bg-[var(--hover)] on-group-hover:opacity-100 group-focus-within:opacity-100 in-[[aria-expanded=true]]:opacity-100 max-[1023px]:opacity-100">
                          <Icon name="ellipsis" size={16} />
                        </span>
                      }
                    >
                      {(close) => (
                        <div role="menu" data-menu className="py-1">
                          {/* A link's row opens where it lives, so its own
                              screen — its name, its address to change,
                              its comments — is reached from here.
                              `docs/specs/docs.md`, "A link's address". */}
                          {f.kind === 'link' && (
                            <button
                              role="menuitem"
                              data-row
                              data-testid="edit-link-row"
                              onClick={() => {
                                close()
                                onOpen(f.id)
                              }}
                              className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                              style={{ height: 'var(--row-h)' }}
                            >
                              <Icon name="link" size={16} />
                              {W.editLink}
                            </button>
                          )}
                          {onMove && (mayMove?.(f) ?? true) && (
                            <button
                              role="menuitem"
                              data-row
                              data-testid="move-file-row"
                              onClick={() => {
                                close()
                                onMove(f)
                              }}
                              className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                              style={{ height: 'var(--row-h)' }}
                            >
                              <Icon name="folder" size={16} />
                              {W.moveTo}
                            </button>
                          )}
                          {mayDelete?.(f) && (
                            <button
                              role="menuitem"
                              data-row
                              data-testid="delete-file-row"
                              onClick={() => {
                                close()
                                onDelete(f)
                              }}
                              /* Where it is shown, read while the hand is on
                                 it, so the press asks at once. */
                              onPointerEnter={() => f.kind === 'upload' && void readShownIn(f.id).catch(() => {})}
                              onFocus={() => f.kind === 'upload' && void readShownIn(f.id).catch(() => {})}
                              className="flex w-full items-center gap-3 px-3 text-left text-base text-danger"
                              style={{ height: 'var(--row-h)' }}
                            >
                              <Icon name="trash" size={16} />
                              {f.kind === 'link' ? W.deleteLink : f.kind === 'upload' ? W.deleteFile : W.deleteDocument}
                            </button>
                          )}
                        </div>
                      )}
                    </Popover>
                  )}
              </Slot>
              {/* No arrow at the end: the whole row is the door, and a
                    chevron on every one of forty rows is forty marks saying
                    the same nothing. A link's mark, that it leaves, is in
                    its download's slot. */}
            </div>
          </div>
        )
      })}
    </Panel>
  )

  const moving = useRef<HTMLDivElement>(null)
  const onPin = pinIt
    ? (id: string, to: boolean) => {
        pinPressed()
        pinIt(id, to)
      }
    : undefined
  usePinMotion(moving, rows, folders)

  return (
    <div ref={moving} className="contents">
      {grid ? (
        rows.length > 0 && <PictureGrid rows={rows} onShow={(f) => void show(pictures.indexOf(f))} onPin={onPin} />
      ) : (
        <>
          {pinned.length > 0 && (
            <div className="flex shrink-0 flex-col" data-pinned>
              {/* No "Pinned" over them: a page standing at the head of the
                  list says it was put there, and the word was one more line
                  between the kinds and the work. */}
              <PinnedCards rows={pinned} thumbs={thumbs} onPress={(f) => void press(f)} onPin={onPin} />
            </div>
          )}
          {(rest.length > 0 || folderRows.length > 0) && panel(rest)}
        </>
      )}
      {looking && pictures[looking.at] && (
        /* One lightbox paged through, not one per picture: keyed by the
           picture, each turn of the page opened it again — the dim fading
           in and the picture growing — which is the jerk of paging. */
        <Lightbox
          url={looking.url}
          quick={looking.quick}
          name={pictures[looking.at]!.name}
          counter={pictures.length > 1 ? `${looking.at + 1} / ${pictures.length}` : undefined}
          onPrev={looking.at > 0 ? () => void show(looking.at - 1) : undefined}
          onNext={looking.at < pictures.length - 1 ? () => void show(looking.at + 1) : undefined}
          onClose={() => setLooking(null)}
        />
      )}
      {files.view}
    </div>
  )
}

/* --------------------------------------------------------------- pictures */

/**
 * The Images kind, as pictures rather than rows — `docs/specs/docs.md`,
 * "Pictures, large". Three to a row on a desk, two from 1024 down and on
 * a phone, where three would be tiles a thumb cannot tell apart. Every
 * slot is four by three whatever the picture, filled by it (`cover`): the
 * rows line up, and the room is there before the bytes are, so nothing
 * moves as they land. The name and size come up over the foot of the
 * tile under the pointer, and stay there on a screen with no pointer.
 */
function PictureGrid({
  rows,
  onShow,
  onPin,
}: {
  rows: DocRow[]
  onShow: (f: DocRow) => void
  onPin?: ((id: string, pinned: boolean) => void) | undefined
}) {
  return (
    <div data-picture-grid className="grid shrink-0 grid-cols-3 gap-3 max-[1023px]:grid-cols-2 max-[639px]:gap-2">
      {rows.map((f) => (
        <div
          key={f.id}
          data-file
          data-file-id={f.id}
          data-kind={f.kind}
          className="group relative overflow-hidden bg-sunken"
          style={{ borderRadius: 'var(--r-row)' }}
        >
          <button
            data-open-file
            aria-label={W.open(f.name)}
            onClick={() => onShow(f)}
            className="relative block aspect-[4/3] w-full transition-transform duration-150 ease-out active:scale-[0.98]"
          >
            <span className="absolute inset-0 flex items-center justify-center text-ink-3">
              <Icon name="image" size={24} />
            </span>
            {f.thumb_url && (
              <Picture
                data-file-thumb
                src={f.thumb_url}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover"
              />
            )}
            {/* Its name over a shade at the foot, so it reads on any picture. */}
            <span
              className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-0 px-3 pt-8 pb-2 text-left opacity-0 transition-opacity duration-200 ease-out on-group-hover:opacity-100 group-focus-within:opacity-100 max-[1023px]:opacity-100"
              style={{ background: 'linear-gradient(to top, rgb(0 0 0 / 0.6), transparent)', color: '#fff' }}
            >
              <span className="w-full truncate text-sm font-medium">{f.name}</span>
              <span className="text-xs" style={{ color: 'rgb(255 255 255 / 0.8)' }}>
                {what(f)}
              </span>
            </span>
          </button>
          {/* A hairline drawn over the picture, inside its corners: a dark
              screenshot on the dark page had no edge and ran into the next. */}
          <Edge />
          <span className="absolute top-2 right-2 flex items-center gap-1">
            {onPin && (
              <button
                data-testid="file-pin"
                aria-pressed={Boolean(f.pinned_at)}
                aria-label={f.pinned_at ? W.unpinName(f.name) : W.pinName(f.name)}
                title={f.pinned_at ? W.unpin : W.pinToTop}
                onClick={() => onPin(f.id, !f.pinned_at)}
                className={`flex size-8 items-center justify-center rounded-full transition-opacity duration-150 ease-out ${
                  f.pinned_at ? '' : 'opacity-0 on-group-hover:opacity-100 focus-visible:opacity-100 max-[1023px]:opacity-100'
                }`}
                style={{ background: 'rgb(0 0 0 / 0.48)', color: f.pinned_at ? 'var(--picture-accent)' : '#fff' }}
              >
                <Icon name="pin" size={16} />
              </button>
            )}
            <button
              data-testid="file-save"
              aria-label={W.downloadName(f.name)}
              title={W.download}
              onClick={() => void save(f)}
              className="flex size-8 items-center justify-center rounded-full opacity-0 transition-opacity duration-150 ease-out on-group-hover:opacity-100 focus-visible:opacity-100 max-[1023px]:opacity-100"
              style={{ background: 'rgb(0 0 0 / 0.48)', color: '#fff' }}
            >
              <Icon name="download" size={16} />
            </button>
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * A pin moves the thing, rather than making it vanish from one place and
 * appear in another — `docs/specs/docs.md`, "Pinning moves".
 *
 * Every row, page and tile is measured after each drawing. When what is
 * pinned changes, each one that was there before slides from where it was
 * to where it is (the first-last-invert-play of layout motion), and one
 * that is new — a document's page coming to the head — rises in from a
 * little smaller. Unpinning is the same walk back. Only when the pins
 * change: switching a kind or a choice of whose is a press that redraws,
 * and nothing a press like that does is animated.
 */
/* When a pin was last pressed: only a change of pins that follows a press
   moves anything. A kept copy that was a pin behind the server's answer
   redrew the head with a slide on opening the screen. One clock for the
   screen, so a folder's pin, pressed on a row drawn outside the list's
   rows, is a press too. */
const pinPress = { at: Number.NEGATIVE_INFINITY }
export const pinPressed = () => {
  pinPress.at = performance.now()
}

function usePinMotion(box: React.RefObject<HTMLDivElement | null>, rows: DocRow[], folders: DocRow[]) {
  const last = useRef<Map<string, { x: number; y: number }>>(new Map())
  const lastPins = useRef<string | null>(null)
  const lastIds = useRef<string>('')
  /* A folder's pin moves it among the folders as a file's moves it among
     the files. */
  const all = [...folders, ...rows]
  const pins = all
    .filter((f) => f.pinned_at)
    .map((f) => f.id)
    .join(',')
  const ids = all
    .map((f) => f.id)
    .sort()
    .join(',')
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again only when what is listed or pinned changes; the box is a ref
  useLayoutEffect(() => {
    const root = box.current?.parentElement
    if (!root || !box.current) return
    const origin = root.getBoundingClientRect()
    const now = new Map<string, { el: HTMLElement; x: number; y: number }>()
    for (const el of box.current.querySelectorAll<HTMLElement>('[data-file-id], [data-folder][data-folder-id]')) {
      const r = el.getBoundingClientRect()
      now.set(`${el.dataset.fileId ?? el.dataset.folderId}:${el.hasAttribute('data-pinned-card') ? 'page' : 'row'}`, {
        el,
        x: r.left - origin.left,
        y: r.top - origin.top,
      })
    }
    /* Pins changed over the same rows: the press on a pin, or its answer. */
    const moved =
      lastPins.current !== null && lastPins.current !== pins && lastIds.current === ids && performance.now() - pinPress.at < 1000
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (moved && !still) {
      const going: Animation[] = []
      for (const [key, { el, x, y }] of now) {
        /* A document pinned leaves its row and comes up as a page: the page
           starts from where the row was. */
        const was = last.current.get(key) ?? last.current.get(key.replace(/:page$/, ':row'))
        const fresh = !last.current.has(key)
        const ease = 'cubic-bezier(0.23, 1, 0.32, 1)'
        if (was) {
          const dx = was.x - x
          const dy = was.y - y
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
          going.push(
            el.animate(
              fresh
                ? [
                    { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(0.96)` },
                    { opacity: 1, transform: 'none' },
                  ]
                : [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
              { duration: 240, easing: ease },
            ),
          )
        } else {
          el.animate(
            [
              { opacity: 0, transform: 'scale(0.96)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 220, easing: ease },
          )
        }
      }
    }
    last.current = new Map([...now].map(([k, v]) => [k, { x: v.x, y: v.y }]))
    lastPins.current = pins
    lastIds.current = ids
  }, [pins, ids])
}

/* ----------------------------------------------------------------- pinned */

/**
 * Pinned rows at the head of the list, each drawn as a page —
 * `docs/specs/docs.md`, "A pinned document is a page". No card around it:
 * the page is the thing, a US Letter sheet (17 by 22) as wide as its column,
 * with its mark at the top, its name, and its first lines set small, as a
 * page held at arm's length reads. Two more sheets stand behind it; under
 * the pointer it lifts a little. Under it, only when it last changed.
 * Drawn from the list's own answer — nothing is asked for after the page
 * is on the screen.
 */
function PinnedCards({
  rows,
  thumbs,
  onPress,
  onPin,
}: {
  rows: DocRow[]
  thumbs?: Map<string, string> | undefined
  onPress: (f: DocRow) => void
  onPin?: ((id: string, pinned: boolean) => void) | undefined
}) {
  return (
    /* Columns that share the list's width, so the row of pages starts and
       ends where the list under it does: four across a desktop, by decision — it was as many 204-wide pages as fitted, three on
       most screens — three on a tablet, two on a phone. An empty column
       keeps its place, so one page is not stretched across the list. */
    <div className="grid grid-cols-2 gap-6 pt-1 sm:grid-cols-3 lg:grid-cols-4">
      {rows.map((f) => (
        <PinnedCard key={f.id} f={f} thumbs={thumbs} onPress={onPress} onPin={onPin} />
      ))}
    </div>
  )
}

function PinnedCard({
  f,
  thumbs,
  onPress,
  onPin,
}: {
  f: DocRow
  thumbs?: Map<string, string> | undefined
  onPress: (f: DocRow) => void
  onPin?: ((id: string, pinned: boolean) => void) | undefined
}) {
  const where = f.kind === 'link' && f.url ? linkInfo(f.url) : null
  const lines = f.preview?.lines ?? []
  const picture = f.preview?.picture ? (thumbs?.get(f.preview.picture) ?? null) : isImage(f) ? (f.thumb_url ?? null) : null
  return (
    <div data-file data-file-id={f.id} data-kind={f.kind} data-pinned-card className="group flex min-w-0 flex-col gap-3">
      {/* The page's room, a US Letter sheet (8½ by 11) as wide as its
          column, so it is its size before anything on it has loaded. */}
      <div
        className="relative w-full shrink-0 cursor-pointer"
        style={{ aspectRatio: '17 / 22' }}
        onPointerEnter={() => f.kind === 'document' && nearFile(f.id)}
        onClick={(e) => {
          if ((e.target as Element).closest('button,a,input,select')) return
          onPress(f)
        }}
      >
        {/* Two sheets under it, standing still. */}
        <span aria-hidden className="paper-under paper-under-1 absolute inset-0" />
        <span aria-hidden className="paper-under paper-under-2 absolute inset-0" />
        <div data-paper className="paper-sheet absolute inset-0 flex flex-col gap-2 overflow-hidden px-4 pt-4 pb-4">
          <span className="flex items-start gap-2">
            {f.kind === 'document' ? (
              <DocMark icon={f.mark_icon ?? null} tint={f.mark_tint ?? null} size={24} />
            ) : where?.brand ? (
              <BrandIcon brand={where.brand} size={24} />
            ) : (
              <span
                className="flex size-6 shrink-0 items-center justify-center text-[8px] font-semibold"
                style={{ ...tileOf(isPdf(f) ? PDF_TINT : 'var(--n-6)'), borderRadius: 8 }}
              >
                {isPdf(f) ? 'PDF' : <Icon name={where ? 'link' : isImage(f) ? 'image' : 'clip'} size={12} />}
              </span>
            )}
            {/* Beside its mark, as the document's own head says it. */}
            {f.for_agents && (
              <span data-file-for-agents className="flex h-6 items-center text-xs text-ink-3">
                {f.for_agents_main === false ? FILE_DETAIL.agentSkill : FILE_DETAIL.forAgents}
              </span>
            )}
            {onPin && (
              <button
                data-testid="file-pin"
                aria-pressed
                aria-label={W.unpinName(f.name)}
                title={W.unpin}
                onClick={() => onPin(f.id, false)}
                className="-mt-1 -mr-1 ml-auto flex size-8 shrink-0 items-center justify-center rounded-full mouse:hover:bg-[var(--hover)]"
                /* Grey, as the page's other quiet marks: in the accent it
                   was the loudest thing on a page that is mostly words. */
                style={{ color: 'var(--ink-3)' }}
              >
                <Icon name="pin" size={14} />
              </button>
            )}
          </span>
          <button
            data-open-file
            onClick={() => onPress(f)}
            className="line-clamp-3 text-left text-base leading-snug font-semibold text-ink"
            style={{ letterSpacing: 'var(--track-title)' }}
          >
            {f.name}
          </button>
          {picture ? (
            <Picture
              src={picture}
              decoding="async"
              className="min-h-px w-full flex-1 bg-sunken object-cover"
              style={{ borderRadius: 4 }}
              lost={<span className="min-h-px w-full flex-1 bg-sunken" style={{ borderRadius: 4 }} />}
            />
          ) : lines.length > 0 ? (
            /* Whole lines, cut only at the page's foot and faded there, as a
               page runs on past its edge. Every block was a flex item free
               to shrink, so on a narrow screen each was squeezed to a box
               shorter than its lines and cut through the middle of one —
               "Security" with its lower half missing. */
            <span
              className="flex min-h-px flex-1 flex-col gap-1 overflow-hidden text-xs leading-4 text-ink-2"
              style={{
                maskImage: 'linear-gradient(to bottom, #000 72%, transparent)',
                WebkitMaskImage: 'linear-gradient(to bottom, #000 72%, transparent)',
              }}
            >
              {lines.map((l, i) => (
                <span key={i} className={l.h ? 'line-clamp-2 shrink-0 font-semibold text-ink' : 'line-clamp-4 shrink-0'}>
                  {l.t}
                </span>
              ))}
            </span>
          ) : (
            <span className="text-xs text-ink-3">{what(f)}</span>
          )}
        </div>
      </div>
      {/* Two lines, who and when: on one, the when — what tells two pages
          apart — was the part cut off. */}
      <span data-file-card-meta className="flex flex-col px-1 text-sm leading-5 text-ink-3">
        {f.kind !== 'folder' && f.author_name && <span className="truncate">{f.author_name}</span>}
        <span className="truncate">{f.updated_at ? W.updated(ago(f.updated_at)) : what(f)}</span>
      </span>
    </div>
  )
}

/**
 * A link added in a window: the address, and the name it goes by — filled
 * from the address as it is pasted (`linkInfo`), and the person's to change.
 * It was one field for the address alone, named after its host until
 * somebody opened it and renamed it. `docs/specs/docs.md`.
 */
export function LinkDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (url: string, name: string) => Promise<void> | void }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [named, setNamed] = useState(false)
  const good = /^https?:\/\/\S+\.\S+/i.test(url.trim())
  const go = () => {
    if (!good) return
    const u = url.trim()
    void onAdd(u, name.trim() || linkInfo(u).name)
    onClose()
  }
  const where = good ? linkInfo(url.trim()) : null
  return (
    <Dialog
      title={W.addALink}
      testId="add-link"
      onClose={onClose}
      footer={
        <div className="flex flex-1 items-center justify-end gap-2">
          <button onClick={onClose} className="h-8 px-3 text-base font-medium text-ink-2">
            {W.cancel}
          </button>
          <button
            data-testid="make-link"
            disabled={!good}
            onClick={go}
            className="flex h-8 items-center rounded-full px-4 text-base font-medium disabled:opacity-40 bg-accent text-on-accent"
          >
            {W.add}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 px-4 pt-2 pb-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-ink-3">{W.link}</span>
          <input
            {...linkField}
            autoFocus
            data-testid="draft-add-link"
            value={url}
            placeholder="https://…"
            onChange={(e) => {
              const v = e.target.value
              setUrl(v)
              /* The name follows the address until somebody types one. */
              if (!named && /^https?:\/\/\S+\.\S+/i.test(v.trim())) setName(linkInfo(v.trim()).name)
            }}
            onKeyDown={(e) => e.key === 'Enter' && go()}
            className="h-10 rounded-[var(--r-row)] px-3 text-base outline-none bg-sunken text-ink"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-ink-3">{W.name}</span>
          <span className="flex items-center gap-2">
            {where &&
              (where.brand ? (
                <span className="flex size-10 shrink-0 items-center justify-center">
                  <BrandIcon brand={where.brand} size={28} />
                </span>
              ) : (
                <span className="flex size-10 shrink-0 items-center justify-center" style={tileOf('var(--n-6)')}>
                  <Icon name="link" size={18} />
                </span>
              ))}
            <input
              {...notALogin}
              data-testid="draft-link-name"
              value={name}
              placeholder={where ? where.name : W.optional}
              onChange={(e) => {
                setName(e.target.value)
                setNamed(true)
              }}
              onKeyDown={(e) => e.key === 'Enter' && go()}
              className="h-10 min-w-px flex-1 rounded-[var(--r-row)] px-3 text-base outline-none bg-sunken text-ink"
            />
          </span>
        </label>
      </div>
    </Dialog>
  )
}

/** A file on its way into Docs — `docs/specs/docs.md`. */
export type Going = {
  key: string
  name: string
  size: number
  /** How much of it has gone, nought to one. */
  fraction: number
  /** Why it stopped, if it did. */
  failed: string | null
}

/**
 * What is going up, at the head of the list, each with how far it has got.
 *
 * The button used to send the file and say nothing until the list came back
 * with it — a four-megabyte PDF on a slow line was ten seconds of a page that
 * looked as if the press had not been heard. Each file is a row the moment it
 * is chosen, in the place it will stand, with a line that fills as it goes;
 * one that fails says so and can be sent again.
 */
export function GoingRows({
  going,
  onCancel,
  onRetry,
}: {
  going: Going[]
  onCancel: (key: string) => void
  onRetry: (key: string) => void
}) {
  if (going.length === 0) return null
  return (
    <Panel className="shrink-0">
      {going.map((g, i) => (
        <div key={g.key} className="contents">
          {i > 0 && <Hairline inset={68} />}
          <div data-going={g.failed ? 'failed' : 'sending'} className="flex items-center gap-3 px-3 py-2">
            <span
              className="flex size-12 shrink-0 items-center justify-center bg-sunken text-ink-3"
              style={{ borderRadius: 'var(--r-row)' }}
            >
              <Icon name="upload" size={18} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="truncate text-base text-ink">{g.name}</span>
              {g.failed ? (
                <span className="flex items-center gap-2 text-sm text-danger">
                  {g.failed}
                  <button data-testid="going-retry" onClick={() => onRetry(g.key)} className="shrink-0 font-medium text-accent">
                    {W.tryAgain}
                  </button>
                </span>
              ) : (
                <span className="flex items-center gap-3">
                  {/* A line that fills, and the number beside it: the line
                      for the glance, the number for somebody waiting. */}
                  <span className="h-1 min-w-px flex-1 overflow-hidden rounded-full bg-track">
                    <span
                      data-going-bar
                      className="block h-full rounded-full transition-[width] duration-200 ease-out bg-accent"
                      style={{ width: `${Math.round(g.fraction * 100)}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-ink-2">
                    {g.fraction >= 1 ? W.finishing : W.sentOf(Math.round(g.fraction * 100), sized(g.size) || `0 ${BYTES.units[1]}`)}
                  </span>
                </span>
              )}
            </span>
            <button
              data-testid="going-cancel"
              aria-label={g.failed ? W.dismiss : W.stopUploading}
              title={g.failed ? W.dismiss : W.stopUploading}
              onClick={() => onCancel(g.key)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full mouse:hover:bg-[var(--hover)] text-ink-3"
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        </div>
      ))}
    </Panel>
  )
}
