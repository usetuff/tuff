import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type AnyExtension,
  type Editor as Tip,
  getExtensionField,
  type Node as TipNode,
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as Prose } from '@tiptap/pm/model'
import { gutterFor, languageName as nameOf, litNow, loadLit } from '../../data/code.js'
import { CODE as W } from '../../words/code.js'
import { Icon } from '../glyphs.jsx'
import { handOf, isChart as isChartLanguage, isDiagram, isDiagramBlock, looksLikeMermaid } from '../../data/diagrams.js'
import { LANGUAGE_NAMES } from '../../words/code.js'
import {
  type BlockView,
  CodeBar,
  CodeOptions,
  CopyCode,
  DiagramBroken,
  DiagramPicture,
  FormulaBroken,
  FormulaShown,
  FormulaTools,
  LanguagePick,
  useDiagramBlock,
  useFormulaBlock,
} from '../code.jsx'
import { isFormulaLanguage } from '../../data/formulas.js'
import { DiagramPreview, DiagramTools, usePreview } from '../diagram.jsx'
import type { OnWords } from '../Editor.jsx'

/**
 * A code block in the editor: its language, wrapped or numbered lines, and
 * a bar to set them.
 *
 * The node is StarterKit's own code block, taken out of the kit and given
 * two attributes and a view: `wrap` and `lineNumbers`, false unless said,
 * beside the `language` it always had. Taken out rather than replaced, so
 * its keys, its ``` rule and its paste stay what they were; `Editor.tsx`
 * turns the kit's copy off and puts this one in.
 *
 * The colours are TipTap's lowlight plugin, which arrives with the
 * highlighter (`data/lit.ts`) after the editor is made. A plugin of the
 * editor's own stands in its place from the start and runs it once it has
 * come, so the editor is never made again and nothing in it moves: the
 * words are in the body's ink until then, the same size.
 *
 * A block in Mermaid is drawn as its diagram, with a bar of icons — Copy,
 * Code, Expand, Comment, the bin. The code stays in the document underneath
 * — it is what the block is — and is shown whenever the caret is in it. A
 * block on Auto detect whose words read as Mermaid is one too, and Mermaid
 * pasted into a body becomes one (`diagramPaste`).
 *
 * A block in `math` is a formula, typeset by KaTeX, the same way: its bar
 * is Copy, Code and the bin, and the caret in it shows its LaTeX.
 */

/* The code block the kit would have made. `addExtensions` is how the kit
   names what it holds; asked once, outside any editor. */
const kit = getExtensionField<(() => AnyExtension[]) | undefined>(StarterKit, 'addExtensions', {
  name: StarterKit.name,
  options: StarterKit.options,
  storage: {},
})
const Kept = kit?.().find((e) => e.name === 'codeBlock') as TipNode | undefined
if (!Kept) throw new Error('StarterKit has no code block')

/** What the editor around a block hands it: what may be done to words chosen — Comment. */
type Storage = { words: { current: OnWords | undefined } | null }

export const CodeBlock = Kept.extend<Record<string, unknown>, Storage>({
  /* A thread may be on a diagram's code, as on any words: the comment mark,
     and no other. */
  marks: 'comment',
  addStorage() {
    return { words: null }
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      /* Long lines wrapped at the block's edge instead of scrolled. */
      wrap: {
        default: false,
        parseHTML: (el: HTMLElement) => el.hasAttribute('data-wrap'),
        renderHTML: (a: { wrap?: unknown }) => (a.wrap === true ? { 'data-wrap': '' } : {}),
      },
      /* A number beside each line. */
      lineNumbers: {
        default: false,
        parseHTML: (el: HTMLElement) => el.hasAttribute('data-line-numbers'),
        renderHTML: (a: { lineNumbers?: unknown }) => (a.lineNumbers === true ? { 'data-line-numbers': '' } : {}),
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeView, {
      /* A press on the bar is the bar's, not a place for the caret. */
      stopEvent: ({ event }) => !!(event.target as HTMLElement | null)?.closest?.('[data-node-control]'),
    })
  },
  addProseMirrorPlugins() {
    /* Ahead of the kit's own paste, which makes a block of what VS Code copies. */
    return [diagramPaste(), ...(this.parent?.() ?? []), numbers(), colours(this.editor)]
  },
})

/* --------------------------------------------------------------- the view */

function CodeView({ node, editor, getPos }: NodeViewProps) {
  const text = node.textContent
  const count = text.split('\n').length
  const wrap = node.attrs.wrap === true
  const numbered = node.attrs.lineNumbers === true
  const writable = editor.isEditable
  const inside = useCaretInside(editor, getPos)
  /* While a list or the switches are open from the bar, the bar stays. */
  const [held, setHeld] = useState(0)
  const hold = (open: boolean) => setHeld((n) => Math.max(0, n + (open ? 1 : -1)))

  /* A diagram shows its code while the caret is in it: typed into, a
     diagram is its words, and the picture comes back on Code pressed again. */
  const box = useRef<HTMLDivElement | null>(null)
  const isFormula = isFormulaLanguage(node.attrs.language)
  const isChart = !isFormula && isDiagramBlock(node.attrs.language, text)
  const hand = handOf(node.attrs.language)
  /* Drawn as something other than its code: a diagram, or a formula. */
  const drawn = isChart || isFormula
  const [view, setView] = useState<BlockView>('diagram')
  useEffect(() => {
    if (inside && drawn) setView('code')
  }, [inside, drawn])
  /* Left by the keys — Escape, which selects the block whole, or an arrow
     past its last line — the picture is drawn again: nothing is under a
     pointer to move. Left by a press elsewhere it stays code, so what was
     pressed does not jump. A block that has only just become a diagram,
     typed or pasted into, is drawn the same way. */
  const keyed = useRef(false)
  useEffect(() => {
    const dom = editor.view.dom
    const key = () => (keyed.current = true)
    const press = () => (keyed.current = false)
    dom.addEventListener('keydown', key, true)
    dom.addEventListener('pointerdown', press, true)
    return () => {
      dom.removeEventListener('keydown', key, true)
      dom.removeEventListener('pointerdown', press, true)
    }
  }, [editor])
  const was = useRef(inside)
  useEffect(() => {
    if (was.current && !inside && drawn && keyed.current) setView('diagram')
    was.current = inside
  }, [inside, drawn])
  const showing: BlockView = inside ? 'code' : view
  const diagram = useDiagramBlock(box, text, isChart, showing, hand)
  const formula = useFormulaBlock(box, text, isFormula, showing)
  const preview = usePreview(text, hand)
  /* The threads on its code, for the picture to open — `selection-comments.md`. */
  const threads = useMemo(() => {
    const ids = new Set<string>()
    node.forEach((c) => {
      for (const m of c.marks) if (m.type.name === 'comment') for (const id of String(m.attrs.ids).split(/\s+/)) if (id) ids.add(id)
    })
    return [...ids].join(' ')
  }, [node])
  /* Comment, where the body takes comments on its words: a document written together. */
  const comment = (editor.storage as unknown as { codeBlock?: Storage }).codeBlock?.words?.current?.comment

  /** Written into the block now, as a picture's resize is: one step of undo, saved at once. */
  const set = (attrs: Record<string, unknown>) => {
    const at = getPos()
    if (typeof at !== 'number' || !editor.isEditable) return
    const tr = editor.state.tr.setNodeMarkup(at, undefined, { ...node.attrs, ...attrs }).setMeta('settle', true)
    editor.view.dispatch(tr)
  }

  /** The diagram, and the caret out of the code it hides: the block is selected whole, as Escape leaves it. */
  const showDiagram = () => {
    setView('diagram')
    const at = getPos()
    if (inside && typeof at === 'number') editor.commands.setNodeSelection(at)
  }
  /** The code, with the caret at its start. */
  const showCode = () => {
    setView('code')
    const at = getPos()
    if (writable && typeof at === 'number')
      editor
        .chain()
        .setTextSelection(at + 1)
        .focus()
        .run()
  }
  /** The block chosen whole, with the ring a picture wears. */
  const choose = () => {
    const at = getPos()
    if (typeof at === 'number') editor.chain().setNodeSelection(at).focus().run()
  }
  const remove = () => {
    const at = getPos()
    if (typeof at !== 'number' || !editor.isEditable) return
    editor.view.dispatch(editor.state.tr.delete(at, at + node.nodeSize).setMeta('settle', true))
    editor.view.focus()
  }
  /** The block's words chosen, and the comment card opened on them, under the picture. */
  const commentOn = () => {
    const at = getPos()
    if (typeof at !== 'number' || !comment || !text.trim()) return
    editor.commands.setTextSelection({ from: at + 1, to: at + 1 + text.length })
    comment(editor)
    /* The card stands; the caret goes back out of the code it hides. */
    if (showing === 'diagram') editor.commands.setNodeSelection(at)
  }
  /** The preview's words, written into the block: the part that changed, one step of undo a burst. */
  const write = (next: string) => {
    const at = getPos()
    const now = typeof at === 'number' ? editor.state.doc.nodeAt(at) : null
    if (typeof at !== 'number' || !now || now.type.name !== 'codeBlock' || !editor.isEditable) return
    const was = now.textContent
    if (was === next) return
    let a = 0
    while (a < was.length && a < next.length && was[a] === next[a]) a++
    let b = 0
    while (b < was.length - a && b < next.length - a && was[was.length - 1 - b] === next[next.length - 1 - b]) b++
    const from = at + 1 + a
    const to = at + 1 + was.length - b
    const mid = next.slice(a, next.length - b)
    const tr = mid ? editor.state.tr.replaceWith(from, to, editor.schema.text(mid)) : editor.state.tr.delete(from, to)
    editor.view.dispatch(closeHistory(tr).setMeta('settle', true))
  }
  /* Back to the block it was opened from, selected whole. */
  const closed = () => {
    preview.hide()
    const at = getPos()
    if (typeof at === 'number' && editor.state.doc.nodeAt(at)?.type.name === 'codeBlock') {
      editor.commands.setNodeSelection(at)
      editor.view.focus()
    }
  }

  return (
    <NodeViewWrapper
      ref={box}
      className="code-block"
      data-code-block
      data-diagram-block={isChart || undefined}
      data-formula-block={isFormula || undefined}
      data-wrap={wrap || undefined}
      data-lines={numbered || undefined}
      data-active={inside || held > 0 || undefined}
      {...(writable ? {} : { 'data-read': '' })}
      style={numbered ? ({ '--gutter': `${gutterFor(count)}px` } as React.CSSProperties) : undefined}
    >
      <CodeBar diagram={drawn}>
        {drawn && showing === 'code' && writable && (
          <>
            <LanguagePick
              value={node.attrs.language}
              said={isChart ? LANGUAGE_NAMES.mermaid : undefined}
              onPick={(id) => {
                set({ language: id })
                if (isDiagram(id) || isChartLanguage(id) || isFormulaLanguage(id)) showDiagram()
              }}
              onOpen={hold}
            />
            <CodeOptions
              wrap={wrap}
              lines={numbered}
              onWrap={(on) => set({ wrap: on })}
              onLines={(on) => set({ lineNumbers: on })}
              onOpen={hold}
            />
          </>
        )}
        {drawn && showing === 'code' && !writable && <ReadName language={node.attrs.language} chart={isChart} />}
        {isFormula ? (
          <FormulaTools
            code={() => node.textContent}
            showingCode={showing === 'code'}
            onCode={() => (showing === 'code' ? showDiagram() : showCode())}
            onRemove={writable ? remove : undefined}
          />
        ) : isChart ? (
          <DiagramTools
            code={() => node.textContent}
            showingCode={showing === 'code'}
            onCode={() => (showing === 'code' ? showDiagram() : showCode())}
            onExpand={preview.show}
            picture={diagram.picture}
            onComment={comment && text.trim() ? commentOn : undefined}
            onRemove={writable ? remove : undefined}
          />
        ) : (
          <>
            {writable ? (
              <>
                <LanguagePick value={node.attrs.language} onPick={(id) => set({ language: id })} onOpen={hold} />
                <CodeOptions
                  wrap={wrap}
                  lines={numbered}
                  onWrap={(on) => set({ wrap: on })}
                  onLines={(on) => set({ lineNumbers: on })}
                  onOpen={hold}
                />
              </>
            ) : (
              <ReadName language={node.attrs.language} />
            )}
            <CopyCode text={() => node.textContent} />
            {writable && (
              <>
                <span aria-hidden className="code-bar-rule" />
                <button type="button" data-code-remove aria-label={W.remove} title={W.remove} className="code-tool" onClick={remove}>
                  <Icon name="trash" size={16} />
                </button>
              </>
            )}
          </>
        )}
      </CodeBar>
      {diagram.picture && <DiagramPicture drawn={diagram.picture} onOpen={preview.show} threads={threads} />}
      {formula.html !== null && <FormulaShown html={formula.html} onPress={choose} onOpen={writable ? showCode : undefined} />}
      {/* The code stays in the document while the picture is up: it is what
          the block holds, and the editor's to keep. */}
      <pre spellCheck={false} style={diagram.picture || formula.html !== null ? { display: 'none' } : undefined}>
        <NodeViewContent<'code'> as="code" style={{ whiteSpace: wrap ? 'pre-wrap' : 'pre' }} />
      </pre>
      {diagram.broken !== null && <DiagramBroken why={diagram.broken} />}
      {formula.broken !== null && <FormulaBroken why={formula.broken} />}
      {preview.open && <DiagramPreview code={text} hand={hand} onWrite={writable ? write : undefined} onClose={closed} />}
    </NodeViewWrapper>
  )
}

/** The language on a block nobody here can change: its name, or nothing for none. */
function ReadName({ language, chart = false }: { language: unknown; chart?: boolean }) {
  const name = nameOf(language) ?? (chart ? LANGUAGE_NAMES.mermaid : null)
  return name ? (
    <span className="code-name" data-code-name>
      {name}
    </span>
  ) : null
}

/** Whether the caret is in this block, in an editor that has it. */
function useCaretInside(editor: Tip, getPos: () => number | undefined): boolean {
  const [inside, setInside] = useState(false)
  useEffect(() => {
    const look = () => {
      const at = getPos()
      const node = typeof at === 'number' ? editor.state.doc.nodeAt(at) : null
      if (!node || !editor.isFocused) return setInside(false)
      const { from, to } = editor.state.selection
      setInside(from > at! && to < at! + node.nodeSize)
    }
    const away = () => setInside(false)
    /* Focus is heard before the press that gave it has put the caret
       down: looked at then, the caret is wherever it was before — inside a
       diagram it was never put in, which showed its code for good. */
    let frame = 0
    const focused = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(look)
    }
    look()
    editor.on('selectionUpdate', look)
    editor.on('focus', focused)
    editor.on('update', look)
    editor.on('blur', away)
    return () => {
      editor.off('selectionUpdate', look)
      editor.off('focus', focused)
      cancelAnimationFrame(frame)
      editor.off('update', look)
      editor.off('blur', away)
    }
  }, [editor, getPos])
  return inside
}

/* ------------------------------------------------------------ pasted */

/**
 * Mermaid pasted into a body becomes a diagram.
 * Not into a code block, where a paste is the
 * words it was, and not a paste that carries files. One step of undo, as
 * any paste; the caret ends past the block, so the picture is drawn at once
 * rather than the code the caret would be in.
 */
function diagramPaste(): Plugin {
  return new Plugin({
    key: new PluginKey('diagramPaste'),
    props: {
      handlePaste: (view, event) => {
        const data = event.clipboardData
        if (!view.editable || !data || data.files.length > 0) return false
        const text = data.getData('text/plain')
        if (!looksLikeMermaid(text)) return false
        const { state } = view
        if (state.selection.$from.parent.type.spec.code) return false
        const type = state.schema.nodes.codeBlock
        if (!type) return false
        const words = text.replace(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\s+$/, '')
        const block = type.create({ language: 'mermaid' }, state.schema.text(words))
        const tr = state.tr.replaceSelectionWith(block, false)
        /* The caret on the line after it — a new one when what follows is
           not a line to write on — never in the code, which would show the
           code instead of the picture. */
        let at = -1
        tr.doc.descendants((n, pos) => {
          if (at >= 0) return false
          if (n === block) at = pos
          return at < 0
        })
        if (at >= 0) {
          const after = at + block.nodeSize
          const next = tr.doc.nodeAt(after)
          const paragraph = state.schema.nodes.paragraph
          if (!(next?.isTextblock && !next.type.spec.code) && paragraph) tr.insert(after, paragraph.create())
          tr.setSelection(TextSelection.create(tr.doc, after + 1))
        }
        view.dispatch(tr.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'))
        return true
      },
    },
  })
}

/* ------------------------------------------------------------ line numbers */

/**
 * A number at the start of each line of a numbered block: a widget, empty,
 * that says its number from CSS (`.code-ln`), so copying the code copies no
 * numbers, and drawn out of the flow beside the line it starts — wrapped,
 * a line's number stands by its first row.
 */
function numbered(doc: Prose): DecorationSet {
  const out: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'codeBlock') return !node.isTextblock
    if (node.attrs.lineNumbers !== true) return false
    const text = node.textContent
    let n = 1
    out.push(lineStart(pos + 1, n))
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) out.push(lineStart(pos + 2 + i, ++n))
    return false
  })
  return DecorationSet.create(doc, out)
}

function lineStart(at: number, n: number): Decoration {
  return Decoration.widget(
    at,
    () => {
      const s = document.createElement('span')
      s.className = 'code-ln'
      s.dataset.n = String(n)
      s.contentEditable = 'false'
      s.setAttribute('aria-hidden', 'true')
      return s
    },
    { side: -1, key: `ln-${n}`, ignoreSelection: true, marks: [] },
  )
}

const lines = new PluginKey<DecorationSet>('codeLines')
function numbers(): Plugin {
  return new Plugin({
    key: lines,
    state: {
      init: (_, { doc }) => numbered(doc),
      apply: (tr, old) => (tr.docChanged ? numbered(tr.doc) : old),
    },
    props: { decorations: (state) => lines.getState(state) },
  })
}

/* ----------------------------------------------------------------- colours */

const lit = new PluginKey<DecorationSet | null>('codeColours')

/** Whether there is a code block anywhere in the body. */
function hasCode(doc: Prose): boolean {
  let found = false
  doc.descendants((n) => {
    if (found) return false
    if (n.type.name === 'codeBlock') found = true
    return !found && !n.isTextblock
  })
  return found
}

/**
 * TipTap's lowlight plugin, run inside this one once the highlighter is
 * here: its state is this plugin's state, and its decorations are drawn
 * from here. Until then there is no state, and nothing is coloured.
 *
 * The highlighter is asked for the first time this editor holds a code
 * block. When it arrives, a transaction that changes nothing but says so
 * starts the colours — not an edit, so nothing is saved or sent for it.
 */
function colours(editor: Tip): Plugin {
  let inner: Plugin | null = null
  const run = () => {
    if (inner) return inner
    const l = litNow()
    if (!l) return null
    inner = l.lowlightPlugin(editor)
    return inner
  }
  return new Plugin({
    key: lit,
    state: {
      init: (config, state) => run()?.spec.state?.init(config, state) ?? null,
      apply: (tr, old, before, after) => {
        const plugin = run()
        const spec = plugin?.spec.state
        if (!spec) return null
        if (old === null || tr.getMeta(lit)) return spec.init({ plugins: [] } as never, after) as DecorationSet
        return spec.apply(tr, old, before, after) as DecorationSet
      },
    },
    props: { decorations: (state) => lit.getState(state) ?? null },
    view: (view: EditorView) => {
      let gone = false
      let asked = false
      const want = (doc: Prose) => {
        if (asked || litNow() || !hasCode(doc)) return
        asked = true
        void loadLit().then(
          () => {
            if (!gone) view.dispatch(view.state.tr.setMeta(lit, true).setMeta('addToHistory', false))
          },
          () => {
            asked = false
          },
        )
      }
      want(view.state.doc)
      return {
        update: (v, before) => {
          if (v.state.doc !== before.doc) want(v.state.doc)
        },
        destroy: () => {
          gone = true
        },
      }
    },
  })
}
