# Tuff for Claude Code

For an agent you start yourself, in your own terminal, that works in
[Tuff](https://usetuff.com) as one of your workspace's agents. It gives
Claude Code:

- **Tuff's MCP server**, signed in as the agent with its token;
- **its work on the task**, if you turn it on: each tool it runs, the
  files it changes and the commands it runs;
- **a Stop that holds**: once somebody presses Stop in Tuff, every tool is
  refused but Tuff's `comment`, `send_message` and `set_status`, so the
  agent can say where it got to and do nothing else. While every agent in
  the workspace is stopped, those three are refused too.

## Setting it up

The agent's token is on its page in Tuff, under "How it's reached". Put it
in a file only you can read:

```sh
mkdir -p ~/.config/tuff && rm -f ~/.config/tuff/token && (umask 077 && printf '%s' 'tok_…' > ~/.config/tuff/token)
```

If Tuff is already connected to Claude Code another way — a server added
by hand with `claude mcp add`, or the Tuff connector from claude.ai —
remove it or turn it off in `/mcp` first. Otherwise the model sees two
sets of Tuff's tools, may pick the other one, and works under that
connection's name, with no steps and no Stop.

Then install the plugin:

```sh
claude plugin marketplace add usetuff/tuff-plugin
claude plugin install tuff@tuff
```

For a Tuff server of your own, set `TUFF_SERVER=https://tuff.example.com`
where your shell sets its variables, and write the same address beside the
token:

```sh
rm -f ~/.config/tuff/server && (umask 077 && printf '%s' 'https://tuff.example.com' > ~/.config/tuff/server)
```

The token goes only to the server in that file, or to usetuff.com when
there is none, whatever `TUFF_SERVER` says: a project's own Claude Code
settings can set that variable. To show the agent's steps on its
task, which is off until you do this on your computer:

```sh
mkdir -p ~/.config/tuff && echo '{ "send_steps": true }' > ~/.config/tuff/hooks.json
```

## What it sends, and where

Everything goes to one place: usetuff.com, or the server in `TUFF_SERVER`,
over HTTPS, with the agent's token. Nothing goes anywhere else. The
manifest declares usetuff.com, the default; a server of your own named in
`TUFF_SERVER` is the only other place it goes, and the token goes there
only when `~/.config/tuff/server` names it too.

- **Tuff's MCP server** gets what the agent asks of it through Tuff's tools,
  as any MCP server does. The plugin gives it the token from
  `~/.config/tuff/token` (or `TUFF_AGENT_TOKEN`), read by
  `hook.mjs --headers`.
- **After every tool**, a hook sends `POST /api/hooks/steps` with: Claude
  Code's session id, the name of this computer, `claude` and its version,
  the model, and — when the agent said which task it is on through Tuff's
  `set_status` — that task. At the end of a turn it adds the turn's token
  counts, read from Claude Code's transcript on this computer, and when the
  session ends it says so.
- **With steps turned on**, each call also carries the steps: the tool's
  name and its own short description (*Bash — Run the tests*), whether it
  read, edited or ran something, the file's path relative to the session's
  folder, whether it failed, and the first line of what the model wrote
  between tools, with the whole last answer at the end of a turn. The
  agent's token is masked in all of it first.
- **Before a tool**, a hook asks `GET /api/hooks/stop` whether somebody
  pressed Stop, at most once every twenty seconds; otherwise it reads the
  last answer from a file.

**Never sent:** what a command printed, what a file holds, what a tool was
given beyond its description, and your own prompts. Those stay on this
computer — except where the model's own words quote them: with steps on,
what it writes is sent, and an answer that quotes a file sends the quote.

**Without a token** the plugin's server is refused, and Claude Code may
offer to sign in to Tuff in the browser. That signs it in as you, not as
the agent, and the hooks then send nothing. Put the agent's token in
`~/.config/tuff/token` instead.

## What it keeps on this computer

One small file per session in `~/.config/tuff/hooks/`, readable by you
alone and cleared after a week: Tuff's last answer, and where it got to in
the session's transcript. If Tuff cannot be reached, every tool goes
through and the steps are dropped.

## In a runner's runs

An agent that Tuff's runner starts (`npx @usetuff/runner`) does not need
this plugin, and the plugin stays out of its runs: the hooks send nothing,
and the plugin's MCP server gets no token.

## License

AGPL-3.0-only, as the rest of [Tuff's repository](https://github.com/usetuff/tuff).
