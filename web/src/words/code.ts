import { say } from '../data/words.js'

/** A code block's bar: its language, how it is drawn, and Copy. */
export const CODE = say('code', 'CODE', {
  /* The language list's first answer: the highlighter guesses. */
  autoDetect: 'Auto detect',
  /* What the language button is, for a screen reader. */
  language: 'Language',
  /* The sliders: how the block is drawn. VS Code's French for both. */
  options: 'Display options',
  wrapLines: 'Wrap lines',
  lineNumbers: 'Show line numbers',
  copy: 'Copy',
  copied: 'Copied',
  remove: 'Remove code block',
  /* A Mermaid block: drawn as its diagram, or shown as the code it is
     written in. GitHub's and Notion's words for the two. */
  show: 'Show as',
  diagram: 'Diagram',
  source: 'Code',
  /* Under a diagram that can't be drawn, before what Mermaid said. */
  broken: 'Couldn’t draw this diagram.',
  /* A diagram's bar, as icons: each one's tooltip and what a screen
     reader hears. Show code is one button that stays down while the code
     is shown. */
  showCode: 'Show code',
  expand: 'Expand',
  comment: 'Comment',
  removeDiagram: 'Remove diagram',
  savePicture: 'Save as picture',
  /* Under a chart that can't be drawn, after `broken`: what to change. The
     six words are typed as they are in every language. */
  chartKind: 'Start with bar, stacked, row, line, area or pie.',
  chartRows: 'Add a line of column names, then a line for each row.',
  chartNumber: (cell: string) => `“${cell}” isn’t a number.`,
  chartMany: 'There’s too much here for one chart.',
  chartBelow: 'A pie can’t have numbers below zero.',
  /* A pie's smallest slices, drawn as one. */
  chartOther: 'Other',
  /* The preview over the window: zoom, the code beside it, and how it is. */
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit to window',
  zoom: 'Zoom',
  close: 'Close',
  diagramCode: 'Diagram code',
  noErrors: 'No errors',
  /* A formula block: its bar, and the line under
     one KaTeX can't read, before what KaTeX said. */
  formula: 'Formula',
  removeFormula: 'Remove formula',
  formulaBroken: 'Couldn’t show this formula.',
})

/*
 * The languages by the names their own projects give them — the same in
 * French, but for the one that is not a language.
 */
export const LANGUAGE_NAMES = say('code', 'LANGUAGE_NAMES', {
  bash: 'Bash',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  css: 'CSS',
  diff: 'Diff',
  go: 'Go',
  graphql: 'GraphQL',
  html: 'HTML',
  ini: 'INI',
  java: 'Java',
  javascript: 'JavaScript',
  json: 'JSON',
  kotlin: 'Kotlin',
  less: 'Less',
  lua: 'Lua',
  makefile: 'Makefile',
  markdown: 'Markdown',
  chart: 'Chart',
  mermaid: 'Mermaid',
  math: 'Formula',
  objectivec: 'Objective-C',
  perl: 'Perl',
  php: 'PHP',
  plaintext: 'Plain text',
  python: 'Python',
  r: 'R',
  ruby: 'Ruby',
  rust: 'Rust',
  scss: 'SCSS',
  sh: 'Shell',
  sql: 'SQL',
  swift: 'Swift',
  toml: 'TOML',
  typescript: 'TypeScript',
  vbnet: 'Visual Basic .NET',
  xml: 'XML',
  yaml: 'YAML',
})
