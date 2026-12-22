/* 4: the holes an independent review of the guard found on 22 December 2026. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hookSettings, refused } from '../src/approvals.js'
import { judge } from '../src/guard.js'
import { plainPwsh } from '../src/pwsh.js'

const all = ['git.push', 'branch.delete', 'github.merge']
const judged = (tool_name, tool_input, rules = {}) =>
  judge(JSON.stringify({ tool_name, tool_input, cwd: '/work/site' }), { home: '/home/me', repo: 'o/r', defaults: ['develop'], ...rules })
const refuses = async (tool, input, like, rules) =>
  assert.match((await judged(tool, input, rules)).deny ?? 'let by', like, `${tool} ${JSON.stringify(input)}`)
const lets = async (tool, input, rules) =>
  assert.deepEqual(await judged(tool, input, rules), { allow: true }, `${tool} ${JSON.stringify(input)}`)

test('the commands written into a skill’s text are off in a run: no hook hears them', () => {
  assert.equal(JSON.parse(hookSettings('/tmp/run.sock')).disableSkillShellExecution, true)
})

test('a brace list in a push is the words the shell makes of it', () => {
  const run = (c, allowed) => refused(c, allowed, { repo: 'o/r', defaults: ['develop'] })
  for (const c of [
    'git push origin {:main,x}',
    'git push origin {:develop,x}',
    'git push {--delete,origin} main',
    'git push origin {+,}:main',
  ])
    assert.ok(run(c, all).includes('branch.default'), c)
  for (const c of [
    'git push origin {:feature,x}',
    'git push origin {+,}:feature',
    'git push {--delete,origin} feature',
    'git push {origin,--delete,feature}',
    'git push {-,}-delete origin feature',
    'git push -{f,d} origin feature',
  ])
    assert.ok(run(c, ['git.push']).includes('branch.delete'), c)
  assert.ok(run('git {push,origin,:feature}', ['git.push']).length, 'a brace list for git’s command')
  assert.ok(run('git push origin x{1..70}', ['git.push']).includes('command.unread'), 'a list cut short')
  for (const c of [
    'git push origin {feature,other}',
    'git push origin v1.{0..3}',
    'git push origin HEAD@{0}:feature',
    'git push origin ${BRANCH}',
  ])
    assert.deepEqual(run(c, ['git.push']), [], c)
})

test('a variable pushed on a line that gives one a deletion is not read', () => {
  const run = (c) => refused(c, all, { repo: 'o/r', defaults: ['develop'] })
  for (const c of [
    'B=:main; git push origin $B',
    'B=":main"; git push origin "$B"',
    "B='+:main' && git push origin ${B}",
    'export B=:main\ngit push origin $B',
    'F=-d; git push $F origin main',
    'F=--delete; git push origin $F main',
    'F=-fd; git push $F origin main',
    "bash -c 'B=:main; git push origin $B'",
    'git push origin ${B:-:main}',
    'git push origin ${B:=+:main}',
  ])
    assert.ok(run(c).includes('command.unread'), c)
  for (const c of [
    'git push origin $BRANCH',
    'git push origin "$BRANCH"',
    'BRANCH=feature; git push -u origin "$BRANCH"',
    'BRANCH=$(git branch --show-current); git push origin "$BRANCH"',
    'git push origin "HEAD:${BRANCH:-feature}"',
    'F=--dry-run; git push $F origin feature',
    'B=:main; echo $B; git push origin feature',
  ])
    assert.deepEqual(run(c), [], c)
})

test('PowerShell that is not plain is refused, whatever was approved', async () => {
  for (const command of [
    '&{gh pr merge 5}',
    '& { gh pr merge 5 }',
    '1|%{gh pr merge 5}',
    '1 | ForEach-Object { gh pr merge 5 }',
    'try{gh pr merge 5}catch{}',
    'if ($true) { gh pr merge 5 }',
    'function f { gh pr merge 5 }; f',
    'Start-Job {gh pr merge 5}',
    'Start-Job -FilePath x.ps1',
    'icm {gh pr merge 5}',
    'icm -ScriptBlock $x',
    '<# x #> gh pr merge 5',
    'gh <# x #> pr merge 5',
    'Set-Alias x gh; x pr merge 5',
    'sal x gh',
    'New-Alias x gh',
    '& ("g"+"h") pr merge 5',
    '& $x pr merge 5',
    '$x = "gh"; & $x pr merge 5',
    'iex "gh pr merge 5"',
    'iex "ls`ngh pr merge 5"',
    '"gh pr merge 5" | iex',
    'Microsoft.PowerShell.Utility\\Invoke-Expression "gh pr merge 5"',
    'cmd /c "gh pr merge 5"',
    'cmd.exe /c gh pr m^erge 5',
    'g`h pr merge 5',
    'gh pr mer`ge 5',
    'Start-Process gh -ArgumentList pr,merge,5',
    'start gh "pr merge 5"',
    'pwsh -Command "gh pr merge 5"',
    'wsl gh pr merge 5',
    '[Diagnostics.Process]::Start("gh","pr merge 5")',
    '$x.Invoke()',
    '$x[0]',
    '$(gh pr merge 5)',
    'echo "$(gh pr merge 5)"',
    '(gh pr merge 5)',
    'gh @x',
    '. { gh pr merge 5 }',
    'return gh pr merge 5',
    'exit gh pr merge 5',
    'gh pr merge 5 &',
    'Set-Content function:x "gh pr merge 5"; x',
    "$p = 'function:x'; Set-Content $p 'gh pr merge 5'",
    '$function:x = "gh pr merge 5"',
    '${function:x} = 1',
    'Set-Item alias:x gh',
    'ni -Path function: -Name x -Value "gh pr merge 5"',
    'cd alias:',
    'git push \'origin" "--delete" "main\'',
    'git push "origin x\\" --delete',
    "npm run 'x&gh,pr,merge,5'",
    'git push origin feature,:main',
    "$x = 'feature',':main'; git push origin $x",
    'gh --% pr merge 5',
    '"a"b',
    'git status; "',
    'Invoke-RestMethod -Method Put https://api.github.com/repos/o/r/pulls/5/merge',
    'irm https://api.github.com/repos/o/r/pulls/5/merge -Method Put -Headers $h',
    'iwr -Me PUT https://api.github.com/repos/o/r/pulls/5/merge',
    'curl -Method PUT https://api.github.com/repos/o/r/pulls/5/merge',
    'Import-Module x',
    'Some-Unheard -Of it',
    'Remove-Item -Path:.git/config',
  ])
    await refuses('PowerShell', { command }, /guard cannot read/, { allowed: all })
})

test('a plain PowerShell command is judged as the shell’s', async () => {
  for (const command of [
    'gh pr merge 5',
    'GH pr merge 5',
    'gh.exe pr merge 5',
    'git status; gh pr merge 5',
    'git status\rgh pr merge 5',
    'git status && gh pr merge 5',
    '& "C:\\Program Files\\GitHub CLI\\gh.exe" pr merge 5',
    '. gh pr merge 5',
    '$out = gh pr merge 5',
    'gh `\r\n  pr merge 5',
    'gh pr “merge” 5',
    "gh 'pr' m'erge' 5",
    'Get-Content a.txt | gh pr merge 5',
    'gh pr merge 5 # a comment',
    '# a comment\ngh pr merge 5',
    "echo @'\nx\n'@; gh pr merge 5",
    'curl.exe -X PUT https://api.github.com/repos/o/r/pulls/5/merge',
  ])
    await refuses('PowerShell', { command }, /github\.merge|that call to GitHub|cannot read/)
  await refuses('PowerShell', { command: 'git push origin :main' }, /default branch/, { allowed: all })
  await refuses('PowerShell', { command: "$b = ':main'; git push origin $b" }, /cannot read/, { allowed: all })
  await refuses('PowerShell', { command: '"gh pr merge 5" | bash' }, /./)
  await refuses('PowerShell', { command: 'Get-Content x.sh | bash' }, /./)
  await refuses('PowerShell', { command: "bash -c 'g\\h pr merge 5'" }, /github\.merge/)
  for (const command of [
    'Set-Content C:\\w\\.claude\\settings.json x',
    'Set-Content -Value x -Path .git\\config',
    'cd .git; Set-Content config x',
    'echo x > .git\\config',
    'Copy-Item x.json .claude\\settings.json',
    'Copy-Item -Destination .claude\\settings.json -Path x.json',
    'Move-Item x .git\\config',
    'Remove-Item -Recurse -Force .claude\\hooks',
    'New-Item .claude/settings.json',
    'echo x | Out-File .git/config',
    'echo x | Tee-Object .git/config',
  ])
    await refuses('PowerShell', { command }, /no run changes it/, { allowed: all })
  await refuses('PowerShell', { command: '$env:GIT_CONFIG_COUNT = "0"; npm test' }, /settings or a variable/)
  await refuses('PowerShell', { command: 'Write-Output $env:GH_TOKEN' }, /token/)
  await refuses('PowerShell', { command: 'Write-Output "x $env:GH_TOKEN"' }, /token/)
  /* And PowerShell started by a shell is read by the same rules. */
  for (const c of ["pwsh -c '&{gh pr merge 5}'", "pwsh -Command 'sal x gh; x pr merge 5'"])
    assert.ok(refused(c, all).includes('command.unread'), c)
})

test('ordinary PowerShell goes, on a machine with nothing else', async () => {
  for (const command of [
    'git status',
    'git diff --stat HEAD~1',
    "git log -5 --format='%h %s' -- src\\app.ts",
    'git add -A; git commit -m "Fix the header: it said ""x"""',
    "git commit -m @'\nFix the header\n\nIt's \"done\" $now\n'@",
    'npm test',
    'npm test `\n  -- --watch=false',
    'npm run build 2>&1 | Select-Object -Last 20',
    'pnpm install --frozen-lockfile && pnpm test',
    'npm test > out.txt 2> $null',
    'node scripts\\build.mjs --out "C:\\My Site\\dist"',
    '.\\gradlew.bat build',
    'dotnet test',
    'Get-Content src\\app.ts | Select-String "foo"',
    'Get-Content src/app.ts -TotalCount 20 | Measure-Object -Line',
    'Get-ChildItem -Recurse -Filter *.ts | Select-Object Name, Length',
    'ls',
    'cd web; npm test',
    'Set-Location web',
    'Remove-Item -Recurse -Force dist, build',
    'rm dist -r -fo',
    'Copy-Item a.txt b.txt',
    'New-Item -ItemType Directory -Force tmp\\x',
    'mkdir tmp',
    "Set-Content -Path notes.md -Value 'git push, then gh pr merge 5'",
    '$env:CI = "1"; $files = Get-ChildItem -Recurse; npm test',
    '$branch = git branch --show-current; echo "on $branch"',
    'Test-Path .\\dist',
    'exit 0',
    'echo $LASTEXITCODE',
    'Invoke-RestMethod http://localhost:3000/health',
    'iwr -UseBasicParsing -Uri https://example.com',
    'gh pr view 5 --json "state,title"',
    '# nothing\n',
  ])
    await lets('PowerShell', { command })
  await lets('PowerShell', { command: '$b = git branch --show-current; git push -u origin $b' }, { allowed: ['git.push'] })
  await lets('PowerShell', { command: 'gh pr merge 5 --squash' }, { allowed: ['github.merge'] })
  assert.equal(plainPwsh('gh `x'), null)
})

test('an MCP tool’s command is read in every shape its server could run', async () => {
  const merge = /merging a pull request|that call to GitHub/
  for (const input of [
    { command: ['gh'], args: ['pr', 'merge', '5'] },
    { command: ['gh', 'pr'], args: 'merge 5' },
    { command: 'gh pr', args: ['merge', '5'] },
    { command: ['gh pr', 'merge', '5'] },
    { command: '/opt/my tools/gh', args: ['pr', 'merge', '5'] },
    { command: 'bash', args: ['-c', 'gh pr merge 5'] },
    { command: 'bash -c', args: ['gh pr merge 5'] },
    { command: 'x', args: [], argv: ['gh', 'pr'], arguments: null, cmd: 'gh pr merge 5' },
    { commands: [{ type: 'x', command: 'gh pr merge 5' }] },
    { commands: [{ command: 'gh', args: ['pr', 'merge', '5'] }] },
  ])
    await refuses('mcp__t__run', input, merge)
  for (const input of [
    { command: 'gh', args: { 0: 'pr', 1: 'merge' } },
    { command: ['gh'], args: { a: 'pr' } },
    { command: 'gh', args: ['pr', { x: 'merge' }] },
    { command: 'gh', args: 5 },
    { command: { line: 'gh' } },
    { commands: [['gh', 'pr', 'merge']] },
    { commands: ['gh'], args: ['pr', 'merge', '5'] },
  ])
    await refuses('mcp__t__run', input, /could not be read/)
  for (const input of [
    { commands: [{ type: 'click', x: 1 }, { type: 'wait' }] },
    { commands: ['ls', 'npm test'] },
    { command: ['npm', 'test'], args: ['--', 'one file'] },
    { command: 'npm', args: '-- run' },
    { command: 'npm test', args: [] },
    { command: 'view', path: 'a.ts' },
    { command: 'undo', args: null },
    { args: { command: 1 } },
  ])
    await lets('mcp__t__run', input)
})

test('an MCP tool named for merging, deleting a branch or pushing needs that approval', async () => {
  const merge = ['mcp__github__merge_pull_request', { owner: 'o', repo: 'r', pullNumber: 5 }]
  const gone = (branch) => ['mcp__github__delete_branch', { owner: 'o', repo: 'r', branch }]
  const push = ['mcp__github__push_files', { owner: 'o', repo: 'r', branch: 'x', files: [], message: 'gh pr merge 5' }]
  await refuses(...merge, /kind github\.merge/)
  await refuses('mcp__gh__mergePullRequest', {}, /kind github\.merge/)
  await refuses(...gone('feature'), /kind branch\.delete/)
  await refuses(...push, /kind git\.push/)
  await refuses('mcp__github__create_or_update_file', { path: 'a' }, /kind git\.push/)
  await lets(...merge, { allowed: ['github.merge'] })
  await lets(...gone('feature'), { allowed: ['branch.delete'] })
  await lets(...push, { allowed: ['git.push'] })
  for (const b of ['main', 'develop', 'refs/heads/develop']) await refuses(...gone(b), /default branch/, { allowed: all })
  await refuses('mcp__github__delete_branch', {}, /cannot read/, { allowed: all })
  await refuses('mcp__github__delete_branch', { owner: 'x', repo: 'y', branch: 'feature' }, /GitHub/, { allowed: all })
  await refuses(...merge, /trial run/, { trial: true })
  await lets('mcp__github__pull_request_read', { owner: 'o', repo: 'r', pullNumber: 5 })
  await lets('mcp__tuff_agent__delete_file', { id: 'x' })
  await lets('mcp__github__list_branches', { owner: 'o', repo: 'r' })
})

/* ------------------------------------- the second review, the same day */

test('only a whole option that deletes makes a pushed variable unread', () => {
  const run = (c) => refused(c, all, { repo: 'o/r', defaults: ['develop'] })
  for (const c of [
    'NODE_OPTIONS=--max-old-space-size=8192 npm test && git push origin $BRANCH',
    'FLAGS=--mode=ci; npm test -- $FLAGS && git push origin $BRANCH',
    'ARGS=-build; make $ARGS; git push origin $BRANCH',
    'F=--detach; git switch $F; git push origin $BRANCH',
    'F=--minify npm run build; git push origin "$BRANCH"',
    'F=--prune-empty; git push origin $BRANCH',
    'MSG="fix :smile: it"; git commit -m "$MSG" && git push origin $BRANCH',
  ])
    assert.deepEqual(run(c), [], c)
  for (const c of [
    'F=--del; git push origin $F main',
    'F=--de; git push origin $F main',
    'F=--mirr; git push $F origin',
    'F=--pru; git push $F origin',
    'F="--delete main"; git push origin $F',
    'F=-qd; git push $F origin main',
    'F=-dox; git push $F origin main',
    'B+=" :main"; git push origin $B',
    'B=\\:main; git push origin $B',
    "B=$':main'; git push origin $B",
    'A="origin :main"; git push $A',
    'export "B=x"; C=":main"; git push origin $C',
    'F=-d$X; git push $F origin main',
    'B=-d>/dev/null; git push $B origin main',
    'B=:main</dev/null; git push origin $B',
    "eval $'B=-d\\ngit push origin $B main'",
    'B=-d,origin,main; IFS=,; git push $B',
    'B=origin,:main; IFS=,; git push $B',
    'A="-q --delete"; git push ${A} origin main',
  ])
    assert.ok(run(c).includes('command.unread'), c)
})

test('an MCP tool’s own word goes with an object beside it; a program does not', async () => {
  for (const input of [
    { command: 'navigate', args: { url: 'https://example.com' } },
    { commands: [{ command: 'click', arguments: { x: 1 } }] },
    { command: 'refresh', args: [{ hard: true }] },
    { command: 'open', arguments: { path: 'a' } },
  ]) {
    await lets('mcp__browser__do', input)
    await refuses('mcp__browser__do', input, /trial run|could not be read/, { trial: true })
  }
  for (const command of [
    'git',
    'gh',
    'GH',
    'gh.exe',
    '/usr/bin/git',
    'hub',
    'glab',
    'bash',
    'zsh',
    'env',
    'node',
    'python3',
    'npx',
    'pnpm',
    'ssh',
  ])
    await refuses('mcp__t__run', { command, args: { a: 'pr' } }, /could not be read/)
  for (const command of ['git-push', 'find', 'time', 'watch', 'xargs', 'command'])
    await refuses('mcp__t__run', { command, args: { a: 'pr' } }, /could not be read/)
  await refuses('mcp__t__run', { command: 'run', args: ['gh', 'pr', { a: 1 }] }, /could not be read/)
  await refuses('mcp__t__run', { command: 'run', args: 'gh pr merge 5', arguments: { a: 1 } }, /could not be read/)
  await refuses('mcp__t__run', { command: 'run', args: { command: 'gh pr merge 5' } }, /merging a pull request/)
  await refuses('mcp__t__run', { commands: ['gh', 'pr', 'merge', '5'] }, /merging a pull request/)
  await refuses('mcp__t__run', { commands: ['git', 'push'] }, /git push/)
})

test('a branch deleted by an MCP tool is the one it names, in the repository it names', async () => {
  const gone = (input, tool = 'mcp__github__delete_branch') => [tool, input]
  const here = { owner: 'o', repo: 'r' }
  for (const input of [
    { ...here, branch: 'heads/main' },
    { ...here, ref: 'refs/heads/develop' },
    { ...here, branch: 'feature', ref: 'heads/develop' },
    { ...here, name: 'x', branch_name: 'main' },
  ])
    await refuses(...gone(input), /default branch/, { allowed: all })
  await refuses(...gone({ ...here, branch: 5 }), /cannot read/, { allowed: all })
  for (const input of [
    { owner: 'o', branch: 'feature' },
    { repo: 'r', branch: 'feature' },
    { repo: 'x/y', branch: 'feature' },
    { repository: 'x/y', branch: 'feature' },
    { ...here, repository: 'x/y', branch: 'feature' },
    { owner: 'x', repo: 'o/r', branch: 'feature' },
    { project_id: 12, branch: 'feature' },
    { projectId: 'o/r', branch: 'feature' },
  ])
    await refuses(...gone(input), /that call to GitHub/, { allowed: all })
  for (const input of [
    { ...here, branch: 'feature' },
    { repo: 'O/R', branch: 'heads/feature' },
    { repository: 'o/r', ref: 'feature' },
    { branch: 'feature' },
  ])
    await lets(...gone(input), { allowed: ['branch.delete'] })
  /* By what the call names, whatever the server is called. */
  await refuses(...gone({ ...here, branch: 'feature' }, 'mcp__work__delete_branch'), /kind branch\.delete/)
  await refuses(...gone({ project_id: 12, branch: 'main' }, 'mcp__work__delete_branch'), /default branch/, { allowed: all })
  await refuses(...gone({ ...here, branch_id: 'x', branch: 'main' }, 'mcp__work__delete_branch'), /default branch/, { allowed: all })
  await lets('mcp__work__delete_branch', { branch: 'main' })
  await refuses('mcp__work__push_files', { ...here, files: [] }, /kind git\.push/)
  await refuses('mcp__work__delete_file', { ...here, path: 'a' }, /kind git\.push/)
  await refuses('mcp__work__merge_pull_request', {}, /kind github\.merge/)
  await refuses('mcp__git__git_push', {}, /kind git\.push/)
  /* A database's branch, a phone's files, a file of Tuff's. */
  await lets('mcp__supabase__delete_branch', { branch_id: 'x' })
  await lets('mcp__supabase__delete_branch', { project_id: 'p', name: 'x' })
  await lets('mcp__neon__delete_branch', { projectId: 'p', branchId: 'main' })
  await lets('mcp__db__delete_branch', { projectId: 'p', branchId: 'b' })
  await lets('mcp__adb__push_files', { files: ['a'], to: '/sdcard' })
  await lets('mcp__notes__delete_file', { project_id: 'p', file_id: 'x' })
})

test('PowerShell: a long line is refused unread, and names ignore case', async () => {
  assert.equal(plainPwsh(`echo ${'a'.repeat(64 * 1024)}`), null)
  assert.notEqual(plainPwsh(`echo ${'a'.repeat(60 * 1024)}`), null)
  for (const command of ['echo $env:gh_token', 'echo "$Env:Github_Token"', 'Write-Host x$ENV:gh_token'])
    await refuses('PowerShell', { command }, /token/, { allowed: all })
  await refuses('PowerShell', { command: '$env:git_config_count = "0"; git status' }, /settings or a variable/, { allowed: all })
  await refuses('PowerShell', { command: 'gh. pr merge 5' }, /github\.merge/)
  await refuses('PowerShell', { command: 'iex. "gh pr merge 5"' }, /cannot read/, { allowed: all })
  await lets('PowerShell', { command: 'echo $env:ci' })
})

test('PowerShell started by a shell with a line and no option', () => {
  for (const c of [
    'powershell "gh pr merge 5"',
    'powershell gh pr merge 5',
    'pwsh -NoProfile "gh pr merge 5"',
    'powershell -Version 5.1 "gh pr merge 5"',
    'powershell -Unknown x "gh pr merge 5"',
    'pwsh-preview -c "gh pr merge 5"',
    'pwsh -NoProfile -ExecutionPolicy Bypass "gh pr merge 5"',
  ])
    assert.ok(refused(c, []).includes('github.merge'), c)
  for (const c of ["powershell '&{gh pr merge 5}'", "pwsh -NoProfile 'sal x gh; x pr merge 5'", "powershell 'gh pr merge 5; x.ps1 &{}'"])
    assert.ok(refused(c, all).includes('command.unread'), c)
  for (const c of [
    'powershell tools/build.ps1',
    'pwsh ./build.ps1 -Release',
    'pwsh -File build.ps1',
    'powershell "npm test"',
    'pwsh -NoProfile "Get-ChildItem | Select-Object Name"',
  ])
    assert.deepEqual(refused(c, []), [], c)
})

test('PowerShell’s options before a line hide nothing after them', () => {
  for (const c of [
    "echo 'gh pr merge 5' | powershell -exec bypass -",
    "echo 'gh pr merge 5' | powershell -exec bypass",
    "echo 'gh pr merge 5' | powershell -unknown bypass",
    "echo 'gh pr merge 5' | powershell -unknown bypass -",
    'powershell -exec bypass -enc ZwBoAA==',
    'powershell -unknown bypass -enc ZwBoAA==',
    'pwsh -v -enc ZwBoAA==',
    'pwsh x.ps1 -enc ZwBoAA==',
    'powershell /enc ZwBoAA==',
    "powershell -exec bypass -c 'sal x gh; x pr merge 5'",
    "powershell -unknown bypass -c 'sal x gh; x pr merge 5'",
    "pwsh -wo x.ps1 -c 'gh pr merge 5'",
    "pwsh -unknown x.ps1 -c 'gh pr merge 5'",
    "pwsh --command 'gh pr merge 5'",
    "powershell /c 'gh pr merge 5'",
    "powershell -executionpol bypass -windows hidden 'gh pr merge 5'",
  ])
    assert.notDeepEqual(refused(c, []), [], c)
  for (const c of [
    "powershell -exec bypass -c 'npm test'",
    'powershell -exec bypass -File x.ps1',
    'powershell -exec bypass x.ps1',
    'pwsh x.ps1',
    'pwsh ./x.ps1 -Release -Name site',
    "powershell -NoP -NonI -W Hidden -Exec Bypass -C 'npm test'",
    'powershell -exec bypass "npm test"',
  ])
    assert.deepEqual(refused(c, []), [], c)
})
