import { inList } from '../../data/words.js'
import { NAME, type Import } from '../../data/imports.js'
import { IMPORT_FROM as W } from '../../words/importFrom.js'

/**
 * What an import brought and what it left behind, and why — under a
 * finished import, for every source. A sentence, then a line of what stayed; nothing when nothing
 * was counted, as for an import from before the report.
 */
export function reportLines(i: Pick<Import, 'source' | 'report' | 'taken'>): {
  came: string | null
  left: string[]
  several: string | null
} {
  const r = i.report ?? {}
  const n = (k: string) => r[k] ?? 0
  const from = NAME[i.source]
  const came = [
    n('tasks') ? W.nTasks(n('tasks')) : null,
    n('documents') ? W.nDocuments(n('documents')) : null,
    n('folders') ? W.nFolders(n('folders')) : null,
    n('comments') ? W.nComments(n('comments')) : null,
    n('files') ? W.nFiles(n('files')) : null,
  ].filter((s): s is string => Boolean(s))
  const left = [
    n('files_big') ? W.filesBig(n('files_big')) : null,
    n('files_withheld') ? W.filesWithheld(n('files_withheld'), from) : null,
    n('files_named') ? W.filesNamed(n('files_named')) : null,
    n('comments_capped') ? W.commentsCapped(n('comments_capped')) : null,
    n('comments_older') ? W.commentsOlder(from) : null,
    n('flattened') ? W.flattened(n('flattened')) : null,
    n('named') ? W.named(n('named')) : null,
    n('numbers_taken')
      ? W.numbersTaken(inList((i.taken?.length ? i.taken : []).slice(0, 20).map((x) => String(x))) || String(n('numbers_taken')))
      : null,
    n('parts_left') ? W.partsLeft(n('parts_left')) : null,
    n('items_partial') ? W.itemsPartial(n('items_partial'), from) : null,
  ].filter((s): s is string => Boolean(s))
  return { came: came.length ? W.broughtAll(came) : null, left, several: n('several') ? W.several(from) : null }
}

export function Report({ of }: { of: Import }) {
  const { came, left, several } = reportLines(of)
  if (!came && !left.length && !several) return null
  return (
    <div data-testid={`import-report-${of.id}`} className="flex flex-col gap-1 px-4 pb-3 text-sm text-ink-3">
      {came && <span className="text-ink-2">{came}</span>}
      {several && <span>{several}</span>}
      {left.length > 0 && (
        <span>
          {W.leftBehind} {left.join(' · ')}
        </span>
      )}
    </div>
  )
}
