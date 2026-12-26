import { useCallback, useEffect, useState, useContext, useRef } from 'react'
import { PROJECT_SAID as W } from '../../words/project.js'
import { MAX_FILE_BYTES } from '@tracker/shared-schema'
import { api, TAB, Refused } from '../../data/api.js'
import { carrying, FILE_TYPES } from '../../data/route.js'
import { offerUndo } from '../../data/undo.js'
import { DOCS } from '../../words/docs.js'
import { KIT } from '../../words/kit.js'
import { LABEL } from '../../data/tools.js'
import { taskChanged } from '../TaskCard.jsx'
import { fileGone } from '../FileDetail.jsx'
import {
  type DocRow,
  type DocsFilter,
  type DocsSource,
  type DocsWhose,
  type Going,
  byRecent,
  folderAt,
  keepDocsView,
  kindOf,
  linkInfo,
  placeOf,
  readDocsView,
} from '../Docs.jsx'
import { upload } from '../../data/upload.js'
import { whyNot } from '../../data/notSent.js'
import { type Dragging } from '../filesDrag.jsx'
import { PersonDoorsContext } from '../PersonCard.jsx'
import { keepOpen } from '../../data/socket.js'
import { holdPictures } from '../../data/warm.js'
import { recall, remember } from '../../data/memory.js'
import { readTemplates } from '../../data/docTemplates.js'
import { anyWorking, readWorking } from '../../data/working.js'
import { runHeard } from '../../data/runs.js'
import { type Post, keep, type FileRow, type ProjectProps } from '../Project.jsx'
import { type ProjectFrame } from './useProjectFrame.js'

/** A folder's own place: its name, and the folders above it, top first. */
export type FolderPlace = {
  id: string
  number: number
  name: string
  folder_id: string | null
  /** Its colour, and each folder's above it. */
  mark_tint?: number | null
  path: { id: string; number: number; name: string; mark_tint?: number | null }[]
}
/** A page of a project's Files. */
type FilesPage = { files: FileRow[]; next_cursor?: string | null; kinds?: string[]; folder?: FolderPlace }
/* Our own drafts first, then what was published — one list, each
   saying which it is. */
type PostsPage = { posts: Post[]; drafts?: Post[] }
const withDrafts = (r: PostsPage): Post[] => [...(r.drafts ?? []).map((p) => ({ ...p, audience: 'author' })), ...r.posts]
/** One of Files' lists, a place, a type and whose: the rows read so far, and the cursor for the rest. A folder's says where it is, or that it is gone. */
type FilesView = { rows: FileRow[]; next: string | null; place?: FolderPlace | null; gone?: boolean }
/** Every list a project's Files has read, by `where|type|whose`, and which types hold anything at all. */
type FilesHeld = { views: Record<string, FilesView>; kinds: DocsFilter[] | null }
const KINDS: readonly DocsFilter[] = FILE_TYPES
const WHOSE_ASKED: Record<DocsWhose, string> = { recent: '', mine: 'whose=mine', shared: 'whose=others' }
/** A page, and the deepest a list is read again in one answer. */
const PAGE = 100
const DEEPEST = 500
/**
 * Which list: the top level (`top`, its
 * folders first, then the files filed nowhere), the whole project flat
 * (`all`, for a type or words set at the top), or one folder (`folder:<id>`).
 */
type Where = 'top' | 'all' | `folder:${string}`
/* Added to Files narrows the top level and the whole project, never a
   folder: what is filed in one was put there. */
const addedOnly = (where: Where, source: DocsSource) => source === 'files' && !where.startsWith('folder:')
const filesAt = (projectId: string, where: Where, type: DocsFilter | null, whose: DocsWhose, source: DocsSource, rest: string) => {
  const asked = [
    where === 'top' ? 'folder=top' : where === 'all' ? '' : `folder=${where.slice('folder:'.length)}`,
    type ? `kind=${type}` : '',
    WHOSE_ASKED[whose],
    addedOnly(where, source) ? 'origin=files' : '',
    rest.replace(/^&/, ''),
  ]
  return `/projects/${projectId}/files?${asked.filter(Boolean).join('&')}`
}
const viewOf = (where: Where, type: DocsFilter | null, whose: DocsWhose, source: DocsSource) =>
  `${where}|${type ?? '*'}|${whose}${addedOnly(where, source) ? '|added' : ''}`
/* Where each project's Files list was last, for a file closed to go back
   to: its own address names only the file. */
const lastList = new Map<string, { kind: string | null; type: DocsFilter | null }>()
/* What memory held, if it is this shape: a build before pages kept the
   whole list as an array under another key, and that is not read. */
function heldFrom(had: unknown): FilesHeld {
  const h = had as FilesHeld | null
  return h && typeof h === 'object' && h.views && typeof h.views === 'object' ? h : { views: {}, kinds: null }
}
const kindsOf = (said: string[] | undefined) => (said ? KINDS.filter((k) => said.includes(k)) : null)
/* Rows read again over rows held. Up to the depth asked, the answer is the
   list; past it, the rows held after the answer's last are kept after it,
   so a list scrolled further than one answer reads does not shrink. */
function readAgain(had: FilesView | undefined, got: FilesPage, depth: number): FilesView {
  const fresh = { rows: got.files, next: got.next_cursor ?? null }
  const last = got.files[got.files.length - 1]
  if (!had || !last || !got.next_cursor || had.rows.length <= depth) return fresh
  const answered = new Set(got.files.map((f) => f.id))
  const beyond = had.rows.filter((r) => !answered.has(r.id) && !r.id.startsWith('pending:') && byRecent(r, last) >= 0)
  return beyond.length ? { rows: [...got.files, ...beyond], next: had.next } : fresh
}
/* A page added at the foot, nothing in it twice. */
function addPage(had: FilesView, got: FilesPage): FilesView {
  const there = new Set(had.rows.map((f) => f.id))
  return { rows: [...had.rows, ...got.files.filter((f) => !there.has(f.id))], next: got.next_cursor ?? null }
}

/**
 * What a project holds that its tabs read here: its announcements and
 * files, and making, uploading and linking them.
 */
export function useProjectContent({
  project,
  canWrite,
  revision,
  objectId,
  meId,
  resolving,
  onNavigate,
  setPosts,
  beat,
  setBeat,
  shown,
  asked,
  kind,
  type,
}: Pick<ProjectProps, 'project' | 'canWrite' | 'revision' | 'objectId' | 'meId' | 'kind' | 'type'> &
  Pick<ProjectFrame, 'resolving' | 'onNavigate' | 'setPosts' | 'beat' | 'setBeat' | 'shown' | 'asked'>) {
  /*
   * One list. The place is the address's
   * (the top level, a folder, Recently Deleted) and so is the Type filter
   * (`?type=images`); whose is a remembered way of looking. One of the
   * kinds' old addresses, `/files/images`, is read as that type and settled
   * on `?type=images` with `replace`, below.
   */
  const [docsView, setDocsView] = useState(() => readDocsView(meId))
  const place = placeOf(kind)
  const inBin = place === 'deleted'
  const oldKind = place && place !== 'deleted' ? place : null
  const asType = (t: string | null | undefined): DocsFilter | null =>
    (FILE_TYPES as readonly string[]).includes(t ?? '') ? (t as DocsFilter) : null
  const docsType: DocsFilter | null = inBin ? null : (oldKind ?? asType(type))
  const docsWhose = docsView.whose
  const docsSource = docsView.source
  const setDocsSource = (source: DocsSource) => {
    setDocsView((v) => ({ ...v, source }))
    keepDocsView(meId, { source })
  }
  const setDocsType = (next: DocsFilter | null) => onNavigate(inBin ? { kind: null, type: next } : { type: next })
  const setDocsWhose = (whose: DocsWhose) => {
    setDocsView((v) => ({ ...v, whose }))
    keepDocsView(meId, { whose })
    /* A choice of whose from the bin leaves it for the top level. */
    if (inBin) onNavigate({ kind: null })
  }
  const openBin = () => onNavigate({ kind: 'deleted' })
  /* The kinds' old addresses, said as what they are now. */
  useEffect(() => {
    if (shown === 'files' && !objectId && oldKind) onNavigate({ kind: null, type: oldKind }, 'settle')
  }, [shown, objectId, oldKind, onNavigate])

  /*
   * Folders. Every folder of the project, held
   * here as one short list: the tiles at the head of a kind, a folder's own
   * tiles, the path at the head of its page, a row's "in Logos" and the
   * Move window are all drawn from it at once. A folder open is a place,
   * `/files/folder/12`, its number turned to its id through this list.
   */
  const folderNumber = folderAt(kind)
  const foldersKey = `folders:${project.id}`
  const [folders, setFoldersNow] = useState<FileRow[] | null>(() => recall<FileRow[]>(foldersKey))
  const setFolders = useCallback(
    (change: (had: FileRow[] | null) => FileRow[] | null) =>
      setFoldersNow((had) => {
        const next = change(had)
        return next === had ? had : remember(foldersKey, next)
      }),
    [foldersKey],
  )
  const readFolders = useCallback(async () => {
    let rows: FileRow[] = []
    let cursor: string | null = null
    /* Five hundred at a time, two thousand at most: a project's folders are
       a short list, and a longer one is still drawn from what is held. */
    for (let i = 0; i < 4; i++) {
      const got: FilesPage = await api<FilesPage>(
        `/projects/${project.id}/files?kind=folders&limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      )
      rows = [...rows, ...got.files]
      cursor = got.next_cursor ?? null
      if (!cursor) break
    }
    keep(rows, project.id, 'file')
    setFoldersNow(remember(foldersKey, rows))
  }, [project.id, foldersKey])
  const folderId =
    folderNumber === null ? null : (folders?.find((f) => f.number === folderNumber)?.id ?? carrying(project.id, folderNumber, 'file'))
  const inFolder = folderNumber !== null
  /* A folder opened as a file — an old link, `/files/7` — is its place,
     `/files/folder/7`, said with `replace`. */
  const openedFolder = shown === 'files' && objectId ? folders?.find((f) => f.id === objectId) : undefined
  const openedNumber = openedFolder?.number ?? null
  useEffect(() => {
    if (openedNumber) onNavigate({ objectId: null, kind: `folder:${openedNumber}` }, 'settle')
  }, [openedNumber, onNavigate])
  /*
   * Files' lists. One per kind and whose, read
   * a page at a time and kept per project, so a tab opens on what it held
   * last and the server's answer replaces it in place.
   */
  const heldKey = `files-list:${project.id}`
  const [held, setHeld] = useState<FilesHeld>(() => heldFrom(recall(heldKey)))
  const heldNow = useRef(held)
  heldNow.current = held
  const keepHeld = useCallback(
    (change: (h: FilesHeld) => FilesHeld) =>
      setHeld((h) => {
        const next = change(h)
        return next === h ? h : remember(heldKey, next)
      }),
    [heldKey],
  )
  /* Which list is on the screen: a folder's, the top level's, or — a type
     set at the top — the whole project's of that type. */
  const where: Where = inFolder ? `folder:${folderId ?? `#${folderNumber}`}` : docsType ? 'all' : 'top'
  const viewKey = viewOf(where, docsType, docsWhose, docsSource)
  const listAt = useCallback(
    (rest: string) => filesAt(project.id, where, docsType, docsWhose, docsSource, rest),
    [project.id, where, docsType, docsWhose, docsSource],
  )
  /* Words at the top level find files in every folder — the whole project,
     as Drive's search box does; in a folder, that folder. */
  const findAt = useCallback(
    (rest: string) => filesAt(project.id, where === 'top' ? 'all' : where, docsType, docsWhose, docsSource, rest),
    [project.id, where, docsType, docsWhose, docsSource],
  )
  const view = held.views[viewKey]
  /* A list not read yet draws what the same place and type held for
     another whose — the screen narrows it to this one on the device —
     until its own answer comes: rows that are true, never an empty claim.
     Every file's list stands in for what was added to Files, which it
     holds, and not the other way round. */
  const standIn = view
    ? null
    : (['recent', 'mine', 'shared'] as const)
        .flatMap((w) =>
          docsSource === 'files'
            ? [viewOf(where, docsType, w, 'files'), viewOf(where, docsType, w, 'all')]
            : [viewOf(where, docsType, w, 'all')],
        )
        .map((k) => held.views[k])
        .find((v) => v !== undefined)
  /* Whether the project has any file at all, added to Files or not — the
     top level's list of every file, read beside the one on the screen —
     so an empty list of what was added is told from an empty project. */
  const everyFile = held.views[viewOf('top', null, docsWhose, 'all')]
  const nothingAtAll = docsSource === 'all' ? true : everyFile ? everyFile.rows.length === 0 && !everyFile.next : null
  /* Rows drawn before the server has them — a link just added — in no
     list until it is read again with them, and on top of whichever is open:
     the screen's narrowing puts each under its own kind. */
  const [pending, setPending] = useState<FileRow[]>([])
  const listRows = view?.rows ?? standIn?.rows ?? null
  const files = pending.length ? [...pending, ...(listRows ?? [])] : listRows
  /* The list somebody is on, for a file opened from it to close back to. */
  if (shown === 'files' && !objectId && !oldKind) lastList.set(project.id, { kind: kind || null, type: docsType })
  const backToList = useCallback(() => {
    const last = lastList.get(project.id)
    onNavigate({ objectId: null, kind: last?.kind ?? null, type: last?.type ?? null })
  }, [project.id, onNavigate])
  /**
   * A change to rows already held, made to every list that holds them — a
   * row deleted, pinned, or drawn before the server has it. Each list's own
   * narrowing is the screen's, so a row put in all of them shows only where
   * it belongs.
   */
  const setFiles = useCallback(
    (change: (had: FileRow[] | null) => FileRow[] | null) =>
      keepHeld((h) => {
        const views: Record<string, FilesView> = {}
        for (const [k, v] of Object.entries(h.views)) views[k] = { ...v, rows: change(v.rows) ?? [] }
        return { ...h, views }
      }),
    [keepHeld],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision and beat are triggers: a new load is a new read, for the effects that hold it
  const load = useCallback(async () => {
    const turn = ++asked.current
    if (shown === 'posts') {
      const got = withDrafts(await api<PostsPage>(`/projects/${project.id}/posts?drafts=1`))
      if (turn !== asked.current) return
      setPosts(remember(`posts:${project.id}`, keep(got, project.id, 'post')))
    }
    if (shown === 'files') {
      /* The project's folders with every read of its Files: a folder made,
         renamed or moved anywhere is a tile here. */
      void readFolders().catch(() => {})
      /* A folder whose id is not known yet: the list of folders says it. */
      if (inFolder && !folderId) return
      /* As deep as the list is held — a hundred at least, five hundred at
         most — so a list somebody scrolled does not shrink under them. */
      const key = viewKey
      const depth = Math.min(DEEPEST, Math.max(PAGE, heldNow.current.views[key]?.rows.length ?? 0))
      const got = await api<FilesPage>(listAt(`&limit=${depth}`)).catch((e: unknown) => {
        /* A folder deleted, or never one: said in place, not waited for. */
        if (inFolder && e instanceof Refused && (e.status === 404 || e.status === 400)) return null
        throw e
      })
      if (turn !== asked.current) return
      if (!got) {
        keepHeld((h) => ({ ...h, views: { ...h.views, [key]: { rows: [], next: null, gone: true } } }))
        return
      }
      keep(got.files, project.id, 'file')
      keepHeld((h) => ({
        views: { ...h.views, [key]: { ...readAgain(h.views[key], got, depth), ...(inFolder ? { place: got.folder ?? null } : {}) } },
        kinds: kindsOf(got.kinds) ?? h.kinds,
      }))
      holdPictures(got.files.map((f) => f.thumb_url))
      /* What "New document" offers, so its menu opens with it. */
      void readTemplates().catch(() => {})
    }
    /* `beat` too: a post or a document changed on its own screen says so
       through it, and the list it goes back to was waiting for the socket
       to bring the same news — which on a slow runner arrived after the
       test had looked, and showed the deleted announcement still there. */
  }, [project.id, shown, revision, beat, asked, setPosts, viewKey, keepHeld, listAt, readFolders, inFolder, folderId])
  useEffect(() => void load(), [load])
  /* The list open now, read again — for a write that awaited the server
     while the screen turned to the kind it lands in. */
  const loadNow = useRef(load)
  loadNow.current = load

  /** A list's first page, kept, unless it is held already. */
  const readFirst = useCallback(
    async (at: Where, type: DocsFilter | null, whose: DocsWhose, source: DocsSource): Promise<FilesPage | null> => {
      const key = viewOf(at, type, whose, source)
      if (heldNow.current.views[key]) return null
      const got = await api<FilesPage>(filesAt(project.id, at, type, whose, source, `&limit=${PAGE}`))
      keep(got.files, project.id, 'file')
      keepHeld((h) =>
        h.views[key]
          ? h
          : { views: { ...h.views, [key]: { rows: got.files, next: got.next_cursor ?? null } }, kinds: kindsOf(got.kinds) ?? h.kinds },
      )
      return got
    },
    [project.id, keepHeld],
  )
  /* Once the open list is in, the project's first page of each type, so a
     type picked is drawn at once — and the top level's, from a type. */
  const viewHeld = Boolean(view)
  useEffect(() => {
    if (shown !== 'files' || !viewHeld || inFolder || inBin) return
    const soon = setTimeout(() => {
      for (const k of KINDS) if (k !== docsType) void readFirst('all', k, docsWhose, docsSource).catch(() => {})
      if (docsType) void readFirst('top', null, docsWhose, docsSource).catch(() => {})
      /* And the other choice of files at the top level, so the chip turned
         opens whole — and an empty list of what was added is told from an
         empty project. */
      void readFirst('top', null, docsWhose, docsSource === 'files' ? 'all' : 'files').catch(() => {})
    }, 250)
    return () => clearTimeout(soon)
  }, [shown, viewHeld, docsType, docsWhose, docsSource, readFirst, inFolder, inBin])

  /*
   * Find — `docs/specs/find.md`. The words narrow what is held at once, on
   * the screen; when the list has more pages than it holds, they go to the
   * server too, a beat after the last key, and its matches join the ones on
   * the screen. With every row held nothing is asked.
   */
  const [docsWords, setDocsWords] = useState('')
  const [found, setFound] = useState<{ key: string; words: string; rows: FileRow[]; next: string | null } | null>(null)
  const words = docsWords.trim()
  /* Every row held, so words need not ask — never at the top level, whose
     words reach into the folders it does not hold. */
  const whole = Boolean(view && !view.next) && where !== 'top'
  useEffect(() => {
    if (!words || shown !== 'files' || whole) return
    let alive = true
    const soon = setTimeout(() => {
      void api<FilesPage>(findAt(`&limit=${PAGE}&q=${encodeURIComponent(words)}`))
        .then((got) => {
          if (!alive) return
          keep(got.files, project.id, 'file')
          setFound({ key: viewKey, words, rows: got.files, next: got.next_cursor ?? null })
        })
        .catch(() => {})
    }, 150)
    return () => {
      alive = false
      clearTimeout(soon)
    }
  }, [words, shown, whole, project.id, viewKey, findAt])
  const foundHere = found && found.key === viewKey && found.words === words ? found : null
  /** Whether the words have had their whole answer: every row is held, or the server's has come. */
  const findSettled = !words || whole || foundHere !== null

  /*
   * Scrolling reads further — the open list's next page, or the found
   * rows' when words are in the field. Asked once at a time; a page that
   * comes after the list moved on is let go.
   */
  const reading = useRef(false)
  const more = words && !whole ? (foundHere?.next ?? null) : (view?.next ?? null)
  const readMore = useCallback(async () => {
    if (reading.current || !more) return
    reading.current = true
    try {
      const key = viewKey
      if (words && !whole) {
        const got = await api<FilesPage>(findAt(`&limit=${PAGE}&q=${encodeURIComponent(words)}&cursor=${encodeURIComponent(more)}`))
        keep(got.files, project.id, 'file')
        setFound((f) =>
          f && f.key === key && f.words === words && f.next === more ? { ...f, ...addPage({ rows: f.rows, next: f.next }, got) } : f,
        )
        return
      }
      const got = await api<FilesPage>(listAt(`&limit=${PAGE}&cursor=${encodeURIComponent(more)}`))
      keep(got.files, project.id, 'file')
      keepHeld((h) => {
        const had = h.views[key]
        return had && had.next === more ? { ...h, views: { ...h.views, [key]: addPage(had, got) } } : h
      })
    } catch {
      // Asked again when the foot comes into view again.
    } finally {
      reading.current = false
    }
  }, [more, viewKey, words, whole, project.id, keepHeld, listAt, findAt])

  /*
   * The other tools, fetched when the project opens rather than when they
   * are asked for.
   *
   * Filmed frame by frame, switching a tab produced two paints: the bar
   * changed in the frame of the click, because chrome is a pure render, and
   * the content arrived forty milliseconds later when its request came back.
   * Two paints where a person expects one, on every tab, every time — which
   * is what "it redraws with a jerk" is.
   *
   * A tool switch cannot be one paint while the data is still in the air. So
   * the data is not in the air: a project has four tools and somebody who
   * opened it is going to use them, they are four small requests in
   * parallel, and the answers go into the same memory the screens read from.
   * The one being looked at is already on its way from `load`; this is the
   * other three.
   *
   * Only once per project, and never for the tool already being fetched.
   * Deliberately no refresh: each screen refetches itself on arrival, so
   * this is a head start, not a second source of truth.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per project, not on every tab change: that is the thing being avoided
  useEffect(() => {
    let alive = true
    const warm = async () => {
      const jobs: Promise<unknown>[] = []
      if (project.tools.includes('tasks') && shown !== 'tasks') {
        jobs.push(
          api<{ tasks: unknown[] }>(`/projects/${project.id}/tasks`)
            .then((r) => remember(`tasks:${project.id}`, r.tasks))
            .catch(() => {}),
          api<{ lists: unknown[] }>(`/projects/${project.id}/lists`)
            .then((r) => remember(`lists:${project.id}`, r.lists ?? []))
            .catch(() => {}),
        )
      }
      if (project.tools.includes('posts') && shown !== 'posts') {
        jobs.push(
          api<PostsPage>(`/projects/${project.id}/posts?drafts=1`)
            .then((r) => alive && setPosts(remember(`posts:${project.id}`, keep(withDrafts(r), project.id, 'post'))))
            .catch(() => {}),
        )
      }
      if (project.tools.includes('files') && shown !== 'files') {
        /* The list Files opens on: the top level, by whose last chosen here. */
        jobs.push(
          readFirst('top', null, docsView.whose, docsView.source)
            .then((r) => {
              /* Its pictures decoded before Files is opened — `holdPictures`. */
              if (alive && r) holdPictures(r.files.map((f) => f.thumb_url))
            })
            .catch(() => {}),
          /* And its folders, so their tiles open with it. */
          readFolders().catch(() => {}),
        )
      }
      // The tasks screen asks for these itself, so warming them there is the
      // same request twice.
      if (shown !== 'tasks') {
        jobs.push(
          api<{ members: unknown[] }>(`/projects/${project.id}/members`)
            .then((r) => remember(`members:${project.id}`, r.members))
            .catch(() => {}),
        )
      }
      await Promise.all(jobs)
    }
    /*
     * After a pause, not on the click.
     *
     * Somebody walking down the sidebar opens five projects in two seconds
     * and wants none of them warmed; firing four requests per project makes
     * that twenty, which is a burst the rate limiter is right to refuse.
     * A quarter of a second is longer than passing through and shorter than
     * reading anything.
     */
    const soon = setTimeout(() => void warm(), 250)
    return () => {
      alive = false
      clearTimeout(soon)
    }
    // Once per project. Not on every tab change: that is the thing being
    // avoided, not a reason to ask again.
  }, [project.id, setPosts])

  /*
   * Somebody else's change arrives without a reload.
   *
   * The socket carries the fact and this refetches — one path into the data
   * rather than two that can disagree. It is per project, not per workspace:
   * a workspace-wide subscription wakes every device for every change in
   * every project.
   */
  useEffect(() => {
    let statusSoon: ReturnType<typeof setTimeout> | null = null
    const word = (ev: MessageEvent) => {
      /*
       * Somebody else's change, not the echo of your own.
       *
       * Every mutation publishes, so without this every action you take
       * comes back as a message and refetches the screen you are already
       * looking at — a round trip and a re-render for something that has
       * already happened, arriving just late enough to land under whatever
       * you clicked next.
       */
      try {
        const e = JSON.parse(String(ev.data)) as {
          kind?: string
          payload?: {
            actor_id?: string
            tab?: string | null
            object_type?: string | null
            object_id?: string | null
            task_id?: string
            run_id?: string
          }
        }
        /* A run on a task changed or said a step: that task's run block
           reads its runs again, and nothing else does — a runner says a
           step every few seconds. */
        if (e.kind === 'agent.run') {
          if (e.payload?.task_id && e.payload.run_id) runHeard(e.payload.task_id, e.payload.run_id)
          return
        }
        /* What an agent says it is doing changed: that short list is read
           again, and nothing else — the board's columns are not read for
           it. */
        if (e.kind === 'agent.status') {
          /* Once a second and a half after the last word, not once per word:
             an agent changing its line on every call would have every open
             window read once per call. */
          if (statusSoon) clearTimeout(statusSoon)
          statusSoon = setTimeout(() => {
            statusSoon = null
            void readWorking()
          }, 1500)
          return
        }
        /* Any task card on the screen for it reads again — this tab's own
           change too, which the screen below ignores as an echo but a card
           in a room has not seen. `TaskCard.tsx`. */
        if (e.payload?.object_type === 'task' && e.payload.object_id) taskChanged(e.payload.object_id)
        /* A document deleted from another window is said gone where it is
           open — this tab's own delete has already left it. */
        if (e.kind === 'file.delete' && e.payload?.object_id) {
          const gone = e.payload.object_id
          fileGone(gone)
          /* And every list here, the rows past the first page too, which
             reading the list again does not reach. */
          setFiles((had) => had && had.filter((f) => f.id !== gone))
        }
        /*
         * The echo is this tab's, not this person's.
         *
         * It was compared by `actor_id`, and that filtered out every
         * change the same person made from anywhere — so a phone and a
         * desktop signed in as one account each ignored the other's
         * moves and drifted apart until one was reloaded. Measured: a
         * card carried to the top on the desktop stayed third on the
         * phone.
         *
         * An event that names a tab is an echo only for that tab. One
         * that names none is news: every request this tab makes through
         * `api` says its tab, so a change with none came from elsewhere —
         * a token, an MCP agent, a script. It fell back to the person
         * once, and that ignored every change made through the person's
         * own MCP token: an agent connected as them moved the open task
         * Todo → Done and the screen kept saying Todo until a reload. The
         * few uploads this tab sends past `api` cost one read, which is
         * the safe way to be wrong.
         */
        if (e.payload?.tab === TAB) return
      } catch {
        // Unreadable: treat it as news, which is the safe way to be wrong.
      }
      later()
    }
    /*
     * Read once for a flurry, not once for each of it.
     *
     * Every change somebody else made read the screen again at once, so
     * twenty-five cards moved together were twenty-five reads for every
     * window on the project — a hundred windows, five thousand requests.
     * One read a beat after the first word, spread over a little more so
     * the windows do not all ask in the same instant; the words after it
     * are answered by the same read.
     */
    let soon: ReturnType<typeof setTimeout> | null = null
    const later = () => {
      if (soon) return
      soon = setTimeout(
        () => {
          soon = null
          void load()
          setBeat((b) => b + 1)
          /* A task finished takes away what an agent said about it. */
          if (anyWorking()) void readWorking()
        },
        200 + Math.random() * 600,
      )
    }
    /* Opened again when it drops, and the screen read again when it is back
       — whatever changed meanwhile was said to nobody. `data/socket.ts`. */
    const back = () => {
      void load()
      setBeat((b) => b + 1)
    }
    const socket = keepOpen(`/ws/projects/${project.id}?tab=${TAB}`, word, back)
    return () => {
      if (soon) clearTimeout(soon)
      if (statusSoon) clearTimeout(statusSoon)
      socket.stop()
    }
  }, [project.id, load, setBeat, setFiles])

  const pendingFile = (name: string, kind: FileRow['kind'], request: Promise<{ id: string } | null>, url: string | null = null) => {
    const temp = `pending:${Date.now()}`
    setPending((had) => [
      { id: temp, name, kind, url, folder_id: folderId, is_document: kind === 'document', author_id: meId, author_name: '' },
      ...had,
    ])
    resolving.current.set(
      temp,
      request.then((r) => r?.id ?? null),
    )
    return temp
  }

  /*
   * A new document opens in the editor at once — `docs/specs/docs.md`. It
   * was a field asking for a name first, which is a form standing between
   * somebody and the thing they meant to write; the name is the document's
   * first line, written where it is read.
   */
  const [writing, setWriting] = useState(false)
  async function newDocument(template?: string) {
    if (writing) return
    setWriting(true)
    try {
      /* Or from a template: the server writes it, in its maker's language
         and filled in. A draft, either way,
         until it is published. */
      const made = await api<{ id: string }>(`/projects/${project.id}/files`, {
        method: 'POST',
        body: JSON.stringify(
          template
            ? { template, folder_id: folderId, audience: 'author' }
            : { name: 'Untitled', body: {}, folder_id: folderId, audience: 'author' },
        ),
      })
      void load()
      onNavigate({ objectId: made.id })
    } finally {
      setWriting(false)
    }
  }
  /* The shell's doors, for a file's room, which is not this project's tab. */
  const doors = useContext(PersonDoorsContext)
  /* Something just added is shown where it lands: not behind a type it is
     not, nor behind "Shared with me", which it can never be. Without it, a
     link added under Docs went into a list nobody was looking at. */
  const showAdded = (next: DocsFilter) => {
    if (inBin || (docsType && docsType !== next)) setDocsType(null)
    if (docsWhose === 'shared') setDocsWhose('recent')
  }
  /* The window a link is added in — `docs/specs/docs.md`. */
  const [linking, setLinking] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  /*
   * Files going up into Docs, each a row with how far it has got —
   * `docs/specs/docs.md`. From the button, dropped on the page, or pasted.
   */
  const [going, setGoing] = useState<Going[]>([])
  const goingFiles = useRef(new Map<string, { file: File; folder: string | null; abort?: () => void }>())
  const [dropping, setDropping] = useState(false)
  const amend = (key: string, to: Partial<Going>) => setGoing((g) => g.map((x) => (x.key === key ? { ...x, ...to } : x)))
  async function sendUp(key: string) {
    const held = goingFiles.current.get(key)
    if (!held) return
    if (held.file.size > MAX_FILE_BYTES) {
      return amend(key, { failed: W.tooLarge(Math.round(MAX_FILE_BYTES / 1024 / 1024)) })
    }
    amend(key, { fraction: 0, failed: null })
    const made = await upload(held.folder ? `folder:${project.id}:${held.folder}` : project.id, held.file, {
      onProgress: (fraction) => amend(key, { fraction }),
      onAbortable: (abort) => (held.abort = abort),
    })
    /* Stopped by hand: the row is already gone. */
    if (!goingFiles.current.has(key)) return
    if (!made)
      return amend(key, { failed: (await whyNot(held.file)) === 'unreadable' ? KIT.couldNotRead(held.file.name) : W.couldNotUpload })
    /* The row gives way only once the list holds the file, so nothing
       blinks out between the two. */
    await loadNow.current()
    goingFiles.current.delete(key)
    setGoing((g) => g.filter((x) => x.key !== key))
  }
  /* Into the place on the screen — or, dropped on a folder's row, into
     that folder, which is not the list being looked at. */
  function putUpInto(files: FileList | File[] | null | undefined, into: string | null) {
    const given = Array.from(files ?? [])
    if (given[0] && into === folderId) showAdded(kindOf({ kind: 'upload', content_type: given[0].type }))
    for (const file of given) {
      const key = crypto.randomUUID()
      goingFiles.current.set(key, { file, folder: into })
      setGoing((g) => [{ key, name: file.name, size: file.size, fraction: 0, failed: null }, ...g])
      void sendUp(key)
    }
  }
  function putUp(files: FileList | File[] | null | undefined) {
    putUpInto(files, folderId)
  }
  function stopUp(key: string) {
    goingFiles.current.get(key)?.abort?.()
    goingFiles.current.delete(key)
    setGoing((g) => g.filter((x) => x.key !== key))
  }

  /* A link pasted anywhere on Docs is a link added — the address of a Google
     Doc, a Figma file, a pull request is on the clipboard already, and a
     field to put it in is a step between. Not while typing somewhere. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: one paste listener per folder; addLink and putUp are new on every render and read the folder
  useEffect(() => {
    if (shown !== 'files' || objectId || !canWrite) return
    const paste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, [contenteditable="true"]')) return
      /* A file on the clipboard — a screenshot — goes up like a chosen one. */
      if (e.clipboardData?.files.length) {
        e.preventDefault()
        putUp(e.clipboardData.files)
        return
      }
      const text = e.clipboardData?.getData('text/plain').trim() ?? ''
      if (!/^https?:\/\/\S+$/i.test(text)) return
      e.preventDefault()
      void addLink(text)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [shown, objectId, canWrite, folderId])

  /**
   * A link is a file kept somewhere else, so it is made the same way.
   *
   * The name defaults to the host rather than the whole address: a list of
   * full URLs is unreadable, and whoever added it can rename it.
   */
  async function addLink(url: string, given?: string) {
    /* Named by where it goes — "acme/web #41", the Figma file's own name,
       "Google Doc" — rather than by its host. `docs/specs/docs.md`. */
    const name = given?.trim() || linkInfo(url).name
    const request = api<{ id: string }>(`/projects/${project.id}/files`, {
      method: 'POST',
      body: JSON.stringify({ name, url, folder_id: folderId }),
    }).catch(() => null)
    showAdded('links')
    const temp = pendingFile(name, 'link', request, url)
    await request
    /* The row gives way once the list holds the link, so nothing blinks
       out between the two. */
    await loadNow.current().catch(() => {})
    setPending((had) => had.filter((f) => f.id !== temp))
  }
  /*
   * Making a folder, renaming one, and moving anything into one.
   * Each on the screen at once; the list and the
   * folders are read again after, which puts back whatever the server
   * refused.
   */
  const [naming, setNaming] = useState<{ folder: FileRow | null } | null>(null)
  const [moving, setMoving] = useState<DocRow | null>(null)
  const readingAhead = useRef(new Set<string>())
  async function newFolder(name: string) {
    const temp = `pending:${Date.now()}`
    setFolders((had) => [
      ...(had ?? []),
      { id: temp, name, kind: 'folder', url: null, folder_id: folderId, is_document: false, author_id: meId, author_name: '' },
    ])
    const made = await api<{ id: string }>(`/projects/${project.id}/files`, {
      method: 'POST',
      body: JSON.stringify({ name, is_folder: true, folder_id: folderId }),
    }).catch(() => null)
    /* Under its real id before the list is read, so the tile keeps its place. */
    if (made) setFolders((had) => had && had.map((f) => (f.id === temp ? { ...f, id: made.id } : f)))
    else setFolders((had) => had && had.filter((f) => f.id !== temp))
    void load()
  }
  async function renameFolder(f: FileRow, name: string) {
    if (!name || name === f.name) return
    setFolders((had) => had && had.map((x) => (x.id === f.id ? { ...x, name } : x)))
    await api(`/files/${f.id}`, { method: 'PATCH', body: JSON.stringify({ name }) }).catch(() => null)
    void load()
  }
  /*
   * A folder pinned at the head of the folders, or let go, and a folder
   * given a colour. On the screen at once; the
   * folders are read again after, which puts back whatever the server
   * refused.
   */
  async function pinFolder(f: FileRow, pinned: boolean) {
    if (Boolean(f.pinned_at) === pinned) return
    setFolders((had) => had && had.map((x) => (x.id === f.id ? { ...x, pinned_at: pinned ? new Date().toISOString() : null } : x)))
    await api(`/files/${f.id}/pin`, { method: 'PUT', body: JSON.stringify({ pinned }) }).catch(() => null)
    void load()
  }
  async function tintFolder(f: FileRow, tint: number | null) {
    if ((f.mark_tint ?? null) === tint) return
    setFolders((had) => had && had.map((x) => (x.id === f.id ? { ...x, mark_tint: tint } : x)))
    await api(`/files/${f.id}`, { method: 'PATCH', body: JSON.stringify({ mark_tint: tint }) }).catch(() => null)
    void load()
  }
  async function moveTo(f: DocRow, to: string | null): Promise<boolean> {
    if ((f.folder_id ?? null) === to) return false
    if (f.kind === 'folder') setFolders((had) => had && had.map((x) => (x.id === f.id ? { ...x, folder_id: to } : x)))
    /* Filed where it went in every list held, at once: a folder's page
       draws only what is filed in it, so it leaves the one on the screen. */
    setFiles((had) => had && had.map((x) => (x.id === f.id ? { ...x, folder_id: to } : x)))
    const done = await api(`/files/${f.id}`, { method: 'PATCH', body: JSON.stringify({ folder_id: to }) })
      .then(() => true)
      .catch(() => false)
    void load()
    return done
  }
  /*
   * A move said, and offered back — dragged or from Move to…: "Moved to
   * Brand · Undo", the toast deletes use, ⌘Z with it. Undo is the move the
   * other way, to where it was.
   */
  function moveWithUndo(f: DocRow, to: string | null) {
    const from = f.folder_id ?? null
    if (from === to) return
    const name = to ? (folders?.find((x) => x.id === to)?.name ?? DOCS.folder) : (LABEL.files ?? DOCS.folder)
    const moving = moveTo(f, to)
    offerUndo(DOCS.movedTo(name), moving, () => moveTo({ ...f, folder_id: to }, from))
  }
  /* What is in the hand while something is dragged over Files, and where it
     would land. */
  const [dragging, setDragging] = useState<Dragging | null>(null)
  /* The list as it was when a row was picked up, drawn until it is let go. */
  const dragFrozen = useRef<{ rows: DocRow[]; folders: DocRow[] } | null>(null)
  /* A folder's first page, read while the hand is on its row, so it opens
     whole — "Nothing jerks". Once: a folder held is opened on what it held,
     and read again when it opens. As it opens: no type — opening a folder
     drops it — and whose as it is. */
  const nearFolder = useCallback(
    (id: string) => {
      const key = viewOf(`folder:${id}`, null, docsWhose, 'all')
      if (id.startsWith('pending:') || heldNow.current.views[key] || readingAhead.current.has(key)) return
      readingAhead.current.add(key)
      void api<FilesPage>(filesAt(project.id, `folder:${id}`, null, docsWhose, 'all', `&limit=${PAGE}`))
        .finally(() => readingAhead.current.delete(key))
        .then((got) => {
          keep(got.files, project.id, 'file')
          keepHeld((h) =>
            h.views[key]
              ? h
              : { ...h, views: { ...h.views, [key]: { rows: got.files, next: got.next_cursor ?? null, place: got.folder ?? null } } },
          )
          holdPictures(got.files.map((f) => f.thumb_url))
        })
        .catch(() => {})
    },
    [project.id, keepHeld, docsWhose],
  )
  /* A folder deleted leaves the list at once; its Undo is the list's. */
  const dropFolder = (id: string) => setFolders((had) => had && had.filter((f) => f.id !== id))

  return {
    load,
    files,
    folders,
    openedFolder: Boolean(openedFolder),
    folderNumber,
    folderId,
    inFolder,
    place: view?.place ?? null,
    folderGone: Boolean(view?.gone),
    newFolder,
    renameFolder,
    pinFolder,
    tintFolder,
    moveTo,
    dropFolder,
    nearFolder,
    naming,
    setNaming,
    moving,
    setMoving,
    moveWithUndo,
    dragging,
    setDragging,
    dragFrozen,
    putUpInto,
    backToList,
    setFiles,
    kinds: held.kinds,
    answered: Boolean(view),
    found: foundHere?.rows ?? null,
    findSettled,
    more: Boolean(more),
    readMore,
    newDocument,
    doors,
    docsType,
    setDocsType,
    docsWhose,
    setDocsWhose,
    docsSource,
    setDocsSource,
    nothingAtAll,
    inBin,
    openBin,
    docsWords,
    setDocsWords,
    linking,
    setLinking,
    picker,
    going,
    dropping,
    setDropping,
    sendUp,
    putUp,
    stopUp,
    addLink,
  } as const
}
export type ProjectContent = ReturnType<typeof useProjectContent>
