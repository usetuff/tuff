import type { PullMark as Said } from '@tracker/shared-schema'
import { GITHUB as W } from '../../words/github.js'
import { Icon } from '../glyphs.jsx'
import { standing } from '../Github.jsx'

/**
 * The pull request a task has, on its row and its card:
 * the glyph and the colour its own row on the task
 * wears, and its number. With several, the one that matters most and how many
 * there are.
 *
 * One opens where it lives, in a new tab; several open the task, which lists
 * them. A control of its own either way: the press is not the row's, and
 * `data-no-drag` keeps it from picking up the card.
 */
export function PullMark({ pull, onOpen, chip = false }: { pull: Said; onOpen: () => void; chip?: boolean }) {
  const s = standing(pull)
  const gitlab = pull.host === 'gitlab'
  const several = pull.count > 1
  /* GitLab writes a merge request `!7`; GitHub and Gitea write `#7`. */
  const mark = `${gitlab ? '!' : '#'}${pull.number}`
  const said = several ? (gitlab ? W.mergesAre : W.pullsAre)(pull.count, s.word) : (gitlab ? W.mergeIs : W.pullIs)(mark, s.word)
  const look = {
    'data-pull-mark': s.key,
    'data-no-drag': true,
    'aria-label': said,
    title: said,
    /* On a row the press reaches past the mark, inside the row, and the
       mark is no taller than the title's line. */
    className: chip
      ? 'inline-flex h-6 shrink-0 items-center gap-1 px-2 text-sm tabular-nums whitespace-nowrap mouse:hover:bg-[var(--hover)]'
      : "relative inline-flex h-5 shrink-0 items-center gap-1 text-sm tabular-nums whitespace-nowrap after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] mouse:hover:underline",
    style: {
      color: chip ? 'var(--ink-2)' : 'var(--ink-3)',
      ...(chip ? { borderRadius: 'var(--r-pill)', boxShadow: 'inset 0 0 0 1px var(--line)' } : {}),
    },
  }
  const inner = (
    <>
      <Icon name={s.glyph} size={16} style={{ color: s.color }} />
      <span>{several ? pull.count : mark}</span>
    </>
  )
  if (several || !pull.url) {
    return (
      <button
        type="button"
        {...look}
        onClick={(e) => {
          e.stopPropagation()
          onOpen()
        }}
      >
        {inner}
      </button>
    )
  }
  return (
    <a
      {...look}
      href={pull.url}
      target="_blank"
      rel="noreferrer"
      /* A link the browser lets you drag would carry a ghost of itself. */
      draggable={false}
      onClick={(e) => e.stopPropagation()}
    >
      {inner}
    </a>
  )
}
