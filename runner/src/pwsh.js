/**
 * PowerShell's command lines for the guard.
 *
 * Not a PowerShell parser: the plain lines, and a refusal for the rest. A
 * plain line is programs and well-known cmdlets with their words, joined by
 * `|`, `;`, `&&`, `||` or a new line, quoted or not, redirected to a file,
 * a variable given a word or a command's output, `$name` and `$env:NAME`
 * in a word. Everything PowerShell can hide a command in — a block, a
 * bracket, a backtick, an alias, an object's method, a job, a line run as
 * code — is not in it, so it is never misread as a shell's.
 *
 * What is read is written out again as a shell's line, every word in
 * single quotes, which the guard judges as any other.
 */

/* The longest line read, in characters: a line is read on the runner's own thread. */
const LONGEST = 64 * 1024

const V = '[A-Za-z_][A-Za-z0-9_]*'
/* PowerShell takes the typographer's quotes for quotes. */
const SINGLE = /['\u2018-\u201b]/
const DOUBLE = /["\u201c-\u201e]/
const EVERY_QUOTE = /['"\u2018-\u201e]/

/* PowerShell's own short names, which come before any program's. `curl` and `wget` are two of them in Windows PowerShell only. */
const ALIASES = Object.fromEntries(
  (
    'gc=get-content cat=get-content type=get-content gci=get-childitem ls=get-childitem dir=get-childitem ' +
    'ri=remove-item rm=remove-item del=remove-item erase=remove-item rd=remove-item rmdir=remove-item ' +
    'cpi=copy-item cp=copy-item copy=copy-item mi=move-item mv=move-item move=move-item rni=rename-item ren=rename-item ' +
    'ni=new-item md=mkdir sl=set-location cd=set-location chdir=set-location pushd=push-location popd=pop-location gl=get-location ' +
    'pwd=get-location sls=select-string select=select-object where=where-object ?=where-object sort=sort-object group=group-object ' +
    'measure=measure-object compare=compare-object diff=compare-object tee=tee-object echo=write-output write=write-output ' +
    'oh=out-host ft=format-table fl=format-list fw=format-wide gm=get-member gcm=get-command ps=get-process gps=get-process ' +
    'rvpa=resolve-path cvpa=convert-path sc=set-content ac=add-content clc=clear-content sleep=start-sleep ipcsv=import-csv ' +
    'epcsv=export-csv gi=get-item gu=get-unique man=help iwr=invoke-webrequest irm=invoke-restmethod ' +
    /* Known, and never plain. */
    'iex=! icm=! saps=! start=! sajb=! rcjb=! sal=! nal=! ipal=! epal=! gal=! ipmo=! nmo=! rmo=! si=! sp=! sv=! set=! nv=! gv=! rv=! clv=! ' +
    'foreach=! %=! r=! ihy=! h=! history=! ghy=! gwmi=! iwmi=! swmi=! rwmi=! gcim=! icim=! ncim=! scim=! asnp=! nsn=! etsn=! ipsn=! epsn=! ' +
    'gsv=! sasv=! spsv=! spps=! kill=! ii=! gp=! rp=! mp=! cpp=! rnp=! clp=! cli=! gdr=! ndr=! mount=! rdr=! trcm=! sbp=! gbp=! ise=!'
  )
    .split(' ')
    .map((x) => {
      const at = x.indexOf('=')
      return [x.slice(0, at), x.slice(at + 1)]
    }),
)
/* Cmdlets that only read, count, format or print what they are given, and the shell's word each is judged as. */
const READS = {
  'get-content': 'cat',
  'get-childitem': 'ls',
  'get-item': 'ls',
  'select-string': 'grep',
  'import-csv': 'cat',
  'get-filehash': 'cat',
  'test-path': 'ls',
  'resolve-path': 'ls',
  'convert-path': 'ls',
}
const SAYS = new Set(
  (
    'write-output write-host write-error write-warning write-verbose select-object where-object sort-object group-object measure-object ' +
    'compare-object out-string out-null out-host out-default format-table format-list format-wide get-member get-command get-help help ' +
    'get-process get-location get-date get-unique get-host get-random new-guid join-path split-path convertto-json convertfrom-json ' +
    'convertto-csv convertfrom-csv start-sleep clear-host cls clear'
  ).split(' '),
)
/* Cmdlets that change files or go to a folder: the parameters they are read with, those that name a path first. */
const WRITES = {
  'set-content': ['tee', ['path', 'literalpath'], ['value', 'encoding'], ['force', 'nonewline']],
  'add-content': ['tee', ['path', 'literalpath'], ['value', 'encoding'], ['force', 'nonewline']],
  'clear-content': ['tee', ['path', 'literalpath'], [], ['force']],
  'out-file': ['tee', ['filepath', 'literalpath'], ['encoding', 'width'], ['append', 'force', 'nonewline', 'noclobber']],
  'tee-object': ['tee', ['filepath', 'literalpath'], ['encoding'], ['append']],
  'export-csv': ['tee', ['path', 'literalpath'], ['encoding', 'delimiter'], ['append', 'force', 'notypeinformation', 'nti']],
  'remove-item': ['rm', ['path', 'literalpath'], ['erroraction', 'ea'], ['recurse', 'r', 'force', 'fo'], '-r'],
  'copy-item': ['cp', ['path', 'literalpath', 'destination'], [], ['recurse', 'force', 'passthru'], '-r'],
  'move-item': ['mv', ['path', 'literalpath', 'destination'], [], ['force', 'passthru']],
  'rename-item': ['mv', ['path', 'literalpath', 'newname'], [], ['force', 'passthru']],
  'new-item': ['touch', ['path'], ['itemtype', 'type', 'value'], ['force']],
  mkdir: ['mkdir', ['path'], [], ['force']],
  'set-location': ['cd', ['path', 'literalpath'], [], ['passthru']],
  'push-location': ['pushd', ['path', 'literalpath'], [], ['passthru']],
  'pop-location': ['popd', [], [], ['passthru']],
}
/* What a cmdlet of PowerShell's, or a module's, is called: one not above is not read. */
const CMDLET =
  /^(add|approve|assert|backup|block|build|checkpoint|clear|close|compare|complete|compress|confirm|connect|convert|convertfrom|convertto|copy|debug|deny|deploy|disable|disconnect|dismount|edit|enable|enter|exit|expand|export|find|foreach|format|get|grant|group|hide|import|initialize|install|invoke|join|limit|lock|measure|merge|mount|move|new|open|optimize|out|ping|pop|protect|publish|push|read|receive|redo|register|remove|rename|repair|request|reset|resize|resolve|restart|restore|resume|revoke|save|search|select|send|set|show|skip|sort|split|start|step|stop|submit|suspend|switch|sync|tee|test|trace|unblock|undo|uninstall|unlock|unprotect|unpublish|unregister|update|use|wait|watch|where|write)-[a-z]+$/
/* Words that open a statement PowerShell runs as code, and programs whose own line is not a shell's. */
const NOT_PLAIN =
  /^(if|else|elseif|for|while|do|until|switch|function|filter|workflow|configuration|try|catch|finally|trap|return|throw|exit|break|continue|begin|process|end|clean|param|dynamicparam|class|enum|using|in|data|parallel|sequence|inlinescript|define|from|var|cmd|command|wsl|wslg|powershell|powershell_ise|pwsh|start|conhost|wt|forfiles|mshta|wscript|cscript|rundll32|regsvr32|wmic|schtasks|runas|gsudo|sudo)$/
/* Programs that are one, never a `.cmd`. */
const EXE = /^(git|gh|node|curl|wget|python3?|py|rg|dotnet|cargo|go|docker|java|bash|sh)$/
/* A drive that is not a disk's — `function:gh`, `env:X`, `Microsoft.PowerShell.Core\…::` — where writing makes a command or a variable. */
const DRIVE = /^-?[^\s:/]*[^\s:/]{2}:(?!\/\/)|::/

const q = (s) => `'${s.replaceAll("'", `'\\''`)}'`

/* One word read from `i`: its parts, literal or a variable, and where it ends; null for one that is not plain. */
function word(t, i) {
  const parts = []
  let bare = ''
  const lit = (s) => {
    if (parts.length && 'lit' in parts.at(-1)) parts.at(-1).lit += s
    else parts.push({ lit: s })
  }
  const variable = (at) => {
    const m = new RegExp(`^\\$(env:)?(${V})`, 'i').exec(t.slice(at, at + 200))
    if (!m) return null
    const next = t[at + m[0].length]
    /* A longer name, another drive's, or an element of it. */
    if (next !== undefined && /[:?[]|[^\x00-\x7f]/.test(next)) return null
    /* The environment's names ignore case there: `$env:gh_token` is GH_TOKEN. */
    return { name: m[1] ? m[2].toUpperCase() : m[2], env: Boolean(m[1]), end: at + m[0].length }
  }
  /* A here-string: its text whole, `@'` … `'@`; one in double quotes only without a variable or an escape in it. */
  if (t[i] === '@') {
    const m = /^@(['"])[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??\1@/.exec(t.slice(i))
    if (!m || (m[1] === '"' && /[$`]/.test(m[2] ?? ''))) return null
    return { parts: [{ lit: m[2] ?? '' }], quoted: true, bare, end: i + m[0].length }
  }
  const quoted = EVERY_QUOTE.test(t[i] ?? '')
  while (i < t.length) {
    const c = t[i]
    if (SINGLE.test(c) || DOUBLE.test(c)) {
      const kind = SINGLE.test(c) ? SINGLE : DOUBLE
      lit('')
      for (i++; ; i++) {
        if (i >= t.length) return null
        if (kind.test(t[i])) {
          if (!kind.test(t[i + 1] ?? '')) break
          lit(t[i++])
        } else if (kind === DOUBLE && t[i] === '`') return null
        else if (kind === DOUBLE && t[i] === '$' && /[A-Za-z0-9_{($^?:]|[^\x00-\x7f]/.test(t[i + 1] ?? '')) {
          const v = variable(i)
          if (!v) return null
          parts.push(v)
          i = v.end - 1
        } else lit(t[i])
      }
      i++
      /* `"a"b` is two words to PowerShell. */
      if (quoted) break
      continue
    }
    if (/[ \t\r\n;|&<>,]/.test(c)) break
    if (/[`(){}]/.test(c) || (/[^\x21-\x7e]/.test(c) && /[\s\p{C}\p{Z}\u2013-\u2015]/u.test(c))) return null
    if (c === '$') {
      const v = variable(i)
      /* `$x.Name` is a property, and `a$x.b` words. */
      if (!v || (parts.length === 0 && t[v.end] === '.')) return null
      parts.push(v)
      i = v.end
      continue
    }
    bare += c
    lit(c)
    i++
  }
  if (quoted && i < t.length && !/[ \t\r\n;|&<>,]/.test(t[i])) return null
  return { parts, quoted, bare, end: i }
}

const literal = (w) => (w.parts.every((p) => 'lit' in p) ? w.parts.map((p) => p.lit).join('') : null)
const said = (w, slashes) =>
  w.parts.map((p) => ('lit' in p ? q(slashes ? p.lit.replaceAll('\\', '/') : p.lit) : `"$${p.name}"`)).join('') || "''"

/* A cmdlet's words as the parameters it was given and what stands by itself; null when one is not of those it is read with. */
function given(words, takes, flags) {
  const named = {}
  const alone = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const l = literal(w)
    if (w.quoted || !/^-[A-Za-z]/.test(w.bare)) {
      alone.push(w)
      continue
    }
    const name = l?.slice(1).toLowerCase()
    if (flags.includes(name)) continue
    if (!takes.includes(name) || named[name] || i + 1 >= words.length) return null
    named[name] = words[++i]
  }
  return { named, alone }
}

/* A path a cmdlet writes to or goes into: written out, or under one folder a variable names. */
const certain = (w) => w.parts.every((p, i) => 'lit' in p || (i === 0 && (w.parts.length === 1 || /^[\\/]/.test(w.parts[1]?.lit ?? ''))))
const ownDrive = (w) => DRIVE.test((literal(w) ?? w.parts.map((p) => p.lit ?? '').join('')).replaceAll('\\', '/'))

/* One command: its words, as the shell's line it is judged as; null when it is not plain. */
function command(words, called, slashes) {
  const first = literal(words[0])
  if (first === null || first === '' || (words[0].quoted && !called)) return null
  /* `C:\Program Files\GitHub CLI\gh.exe`, `Microsoft.PowerShell.Utility\Invoke-Expression`. */
  /* Windows leaves out the dots a name ends in: `gh.` is `gh`. */
  const path = first.replaceAll('\\', '/').replace(/([^./])\.+$/, '$1')
  const name = path
    .split('/')
    .at(-1)
    .toLowerCase()
    .replace(/\.(exe|com|cmd|bat)$/, '')
  const args = words.slice(1)
  /* `exit 1`: with a command after it, that runs. */
  if (name === 'exit' && args.length < 2 && args.every((w) => /^\d*$/.test(w.bare) && !w.quoted)) return 'echo'
  if (!name || /^[-+!@#=[\]]|=/.test(path) || NOT_PLAIN.test(name)) return null
  const own = path.includes('/') || /\.(exe|com|cmd|bat)$/i.test(path) ? null : (ALIASES[name] ?? null)
  if (own === '!') return null
  const cmdlet = own ?? name
  /* Every word looked at too, on a line before it: a variable in one is still printed. */
  const echo = (ws) => (ws.length ? `echo ${ws.map((w) => said(w, true)).join(' ')}\n` : '')
  if (Object.hasOwn(READS, cmdlet)) {
    if (args.some((w) => ownDrive(w) && cmdlet !== 'select-string')) return null
    const names = args.filter((w) => w.quoted || !w.bare.startsWith('-'))
    return `${echo(args)}${READS[cmdlet]} ${names.map((w) => said(w, true)).join(' ')}`
  }
  if (SAYS.has(cmdlet)) return `echo ${args.map((w) => said(w, true)).join(' ')}`
  if (Object.hasOwn(WRITES, cmdlet)) {
    const [as, paths, takes, flags, flag = ''] = WRITES[cmdlet]
    const g = given(args, [...paths, ...takes], flags)
    if (!g || (as !== 'rm' && args.some((w) => w.list))) return null
    const names = paths.flatMap((p) => (g.named[p] ? [g.named[p]] : []))
    const type = g.named.itemtype ?? g.named.type
    if (type && !/^(file|directory)$/i.test(literal(type) ?? '')) return null
    /* What stands by itself is a path, but for the text `Set-Content` writes, its second. */
    const text = as === 'tee' ? g.alone.splice(names.length ? 0 : 1) : []
    /* The place it is copied to is last, however it was given. */
    const to = names.length > 1 || (names.length && (g.named.destination || g.named.newname)) ? names.pop() : null
    const at = [...names, ...g.alone, ...(to ? [to] : [])]
    if (at.some((w) => !certain(w) || ownDrive(w))) return null
    const rest = [...text, ...takes.flatMap((x) => (g.named[x] ? [g.named[x]] : []))]
    return `${echo(rest)}${as} ${flag} ${at.map((w) => said(w, true)).join(' ')}`
  }
  /* A page asked for by its address, and nothing sent: anything more is not read. */
  if (/^invoke-(webrequest|restmethod)$/.test(cmdlet)) {
    const g = given(args, ['uri', 'timeoutsec', 'method'], ['usebasicparsing'])
    const url = g && (g.named.uri ?? g.alone[0])
    if (!url || g.alone.length > (g.named.uri ? 0 : 1) || !/^https?:\/\//i.test(literal(url) ?? '')) return null
    if (g.named.method && !/^get$/i.test(literal(g.named.method) ?? '')) return null
    return `curl ${said(url, false)}`
  }
  if (own || CMDLET.test(name) || /^[A-Z][A-Za-z]*-[A-Z]\w*$/.test(path.split('/').at(-1))) return null
  /* `curl` where it is `Invoke-WebRequest`. */
  if (/^(curl|wget)$/.test(name) && args.some((w) => /^-(me|cu|bo)/i.test(literal(w) ?? w.bare))) return null
  if (args.some((w) => w.list || w.bare === '--%')) return null
  /*
   * Windows PowerShell hands a program one line with a word's own `"`
   * unescaped, a last `\` before the quote it puts round it, and an empty
   * word left out, so the program's words are others than written. A
   * commit's message may have them: a commit sends nothing.
   */
  const commits = name === 'git' && literal(args[0] ?? { parts: [{ lit: '' }] }) === 'commit'
  if (
    !commits &&
    args.some((w) => {
      const l = w.parts.map((p) => p.lit ?? 'x').join('')
      return l === '' || l.includes('"') || (/\s/.test(l) && l.endsWith('\\'))
    })
  )
    return null
  /* One started by a `.cmd` (npm, pnpm, yarn) has its words read again by cmd, where `&` and `|` start a command. */
  if (!EXE.test(name) && args.some((w) => w.parts.some((p) => /[&|<>^%\n]/.test(p.lit ?? '')))) return null
  /* The program by its own name, whatever ending Windows gave it. */
  const program = path.replace(/\.(exe|com|cmd|bat)$/i, '')
  return [q(program), ...args.map((w) => said(w, slashes))].join(' ')
}

/**
 * A PowerShell line as the shell's line the guard judges, or null when it
 * is not plain. A `\` parts a path on Windows and escapes a letter in a
 * line another shell is handed, so a program's words are read both ways.
 */
export function plainPwsh(text) {
  if (String(text).length > LONGEST) return null
  /* A carriage return alone ends a line too. */
  const t = String(text).replace(/\r\n?/g, '\n')
  const read = (slashes) => {
    let out = ''
    let i = 0
    const blank = () => {
      for (;;) {
        while (t[i] === ' ' || t[i] === '\t') i++
        /* A line carried on to the next. */
        if (t[i] === '`' && t[i + 1] === '\n' && /[ \t]/.test(t[i - 1] ?? '')) i += 2
        else if (t[i] === '#') while (i < t.length && t[i] !== '\n') i++
        else return
      }
    }
    while (i < t.length) {
      blank()
      if (i >= t.length) break
      if (t[i] === '\n' || t[i] === ';') {
        i++
        out += '\n'
        continue
      }
      /* `$x = …`, `$env:X = …`: a word, or a command's output. */
      let set = null
      const m = new RegExp(`^\\$(env:)?(${V})[ \\t]*=(?!=)[ \\t]*`, 'i').exec(t.slice(i, i + 300))
      if (m) {
        set = { env: Boolean(m[1]), name: m[2] }
        i += m[0].length
      }
      let called = false
      if ((t[i] === '&' && t[i + 1] !== '&') || (t[i] === '.' && /[ \t]/.test(t[i + 1] ?? ''))) {
        called = true
        i++
        blank()
      }
      const words = []
      let files = ''
      for (;;) {
        blank()
        const c = t[i]
        if (c === undefined || /[\n;|&]/.test(c)) break
        if (c === ',') {
          if (!words.length) return null
          words.at(-1).list = true
          i++
          blank()
          if (t[i] === '\n') return null
          const w = word(t, i)
          if (!w || w.end === i) return null
          w.list = true
          words.push(w)
          i = w.end
          continue
        }
        const r = /^([1-6*]?)(>>?)(&[12])?/.exec(t.slice(i, i + 5))
        if (r) {
          i += r[0].length
          if (r[3]) continue
          blank()
          const nul = /^\$null(?![\w:.[])/i.exec(t.slice(i, i + 6))
          if (nul) {
            i += nul[0].length
            continue
          }
          const w = word(t, i)
          if (!w || w.end === i || !certain(w) || ownDrive(w)) return null
          files += ` > ${said(w, true)}`
          i = w.end
          continue
        }
        const w = word(t, i)
        if (!w || w.end === i) return null
        words.push(w)
        i = w.end
      }
      if (!words.length) return null
      const lone = words.length === 1 && !called ? words[0] : null
      const value =
        lone && (lone.quoted || /^\d+(\.\d+)?$/.test(lone.bare) || (lone.parts.length === 1 && !('lit' in lone.parts[0]))) ? lone : null
      let line
      if (value) {
        if (set && ownDrive(value)) return null
        line = set ? '' : `echo ${said(value, true)}`
      } else line = command(words, called, slashes)
      if (line === null) return null
      if (set?.env) {
        /* Where git and gh look for their settings on Windows. */
        if (!value || /^(userprofile|homedrive|homepath|appdata|localappdata|pathext|ps\w*)$/i.test(set.name)) return null
        out += `export ${set.name.toUpperCase()}=${said(value, false)}`
      } else if (set) {
        if (/^(home|input|args|matches|this|error|host|pid|ofs|ps\w+)$/i.test(set.name)) return null
        out += value ? `${set.name}=${said(value, false)}` : `${line}${files}\n${set.name}=x`
      } else out += line + files
      const s = /^(&&|\|\||\||;|\n)/.exec(t.slice(i, i + 2))
      if (s) {
        i += s[0].length
        out += s[0] === '|' ? ' | ' : '\n'
        if (s[0] !== ';' && s[0] !== '\n') {
          while (/[\s]/.test(t[i] ?? '') || t[i] === '#') {
            if (t[i] === '\n') i++
            else {
              const was = i
              blank()
              if (i === was) return null
            }
          }
          if (i >= t.length || /[;|&]/.test(t[i]) || /^\$(env:)?\w+[ \t]*=/i.test(t.slice(i, i + 200))) return null
        }
      } else if (i < t.length) return null
    }
    return out
  }
  if (/<#|\0/.test(t)) return null
  const one = read(true)
  if (one === null) return null
  const other = read(false)
  return other === one ? one : `${one}\n${other}`
}
