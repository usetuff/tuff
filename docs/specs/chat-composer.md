# The chat's line

TRA-97: "the main things Slack's composer does — not shortcuts, video or
audio."

## What it was

A single-line `<input>`: words, and a file through the clip. A team talking
about work writes code, lists and links into a message and calls each other
in, and none of that fitted on one line of plain text.

## What it is

A small TipTap document (`web/src/ui/ChatComposer.tsx`), the same schema the
task body uses, so what it sends is drawn by `Doc` like every other body.

- **Aa** shows a row of formatting over the line: bold, italic, underline,
  strike · link, numbered list, bulleted list · quote, code, code block. It
  stays shown until Aa is pressed again — somebody who formats once formats
  the next message too. On a phone the row scrolls sideways rather than
  wrapping to two.
- **Link** turns the row into a field for the address, over the selected
  words — never the browser's prompt. A bare `example.com` becomes
  `https://example.com`; only http(s) is accepted.
- **Emoji** opens every emoji Unicode has, found by a word, last used
  first — `docs/specs/emoji.md`. It was a grid of forty-eight, and somebody
  always wanted the forty-ninth. Picking one leaves the hand in the line;
  `:` and two letters of a name offers the ones that match where the caret
  is, as Slack's line does.
- **@** — typed, or the @ button — opens the room's members under the
  pointer, filtered as one types; ↑↓ choose, Enter or Tab take, Escape
  leaves. The pick is a `mention` node `{ id, label }`, and the server tells
  that person (`mentionedIds` reads the node — `docs/api.md`, Inbox).
- **No @ button with one other person or agent**. A direct
  conversation of two is already addressed to the other one: a person is
  told every message in it, and an agent takes every line said
  to it there as a mention, with or without its name. A button to call in the one person who is already being spoken
  to is a control that does nothing, so the line there has none — not in
  the room, its threads, or a message being edited. `@` typed by hand still
  opens the list and still names them: a person then finds it under
  Mentions as well as in the room, and an agent is told once either way —
  one note per person per message, the mention ranking above the message —
  so nothing it does is wrong, only unnecessary. In a group conversation
  of three or more the button stays: there everybody is told every
  message, but an agent hears only its name, and naming one person is how
  a question in a group is put to them.
- **The clip** is where it was, first on the bottom row, and only in a
  project's room — a file is a row in a project's Docs.

## A question over it

While an agent waits on the reader in this room, a row stands over the line:
the question and its choices as buttons. Over a scheduled message's rows when there are both, and gone
once it is answered. A thread's line has its own.

## A narrow line

The bottom row is as wide as whatever holds the line: a whole
screen, a phone, a conversation beside the work down to 320 pixels, and a
message edited there, in a column under an avatar. At 320 a conversation
with an agent at work had the choice of how it hears a message running
126 pixels past the box, the send arrow outside it; a channel lost six
pixels of the arrow with no agent at all; a phone lost forty.

When the row has no room for all of it, it gives things up in an order,
and only as far as it must:

1. **The choice beside send loses its words for a mark** — a bolt for
   Add to current work, a clock for Next run, a loop for Restart, a
   silenced bell for Not sent — with its words as the tooltip and the
   menu as it was. Every mark is the same size, so a
   change of choice still moves nothing.
2. **The tools pressed least fold behind More** (⋯), from the end: the doc,
   the task, @, then Aa — two at a time at least, since one behind More is
   More in its place. More lists them as rows with their own words; a row
   pressed does what the button did, with the hand back in the line. The
   clip, the emoji and the GIF never fold: they open pickers of their own,
   and a picker inside a menu is a menu nobody finds the way out of.
3. **What stands at the end gets a line of its own** under the tools —
   Cancel and Save in a message edited beside the work — and the tools
   unfold and fold again for the whole width.

Measured, not set at a width: the words are in thirteen languages and the
tools differ from room to room. It is worked out again from the start
whenever the row's width or what stands on it changes, in a layout effect,
so the row is never painted spilling first.

The line under the field, an agent's run, gives up the step it is on
rather than cut it to a letter: what does not fit beside *is working…*
wraps to a second line the slot's height hides, the dot with it, and the
step stays in the line's tooltip.

## On a phone

With the keyboard up a phone has about half a screen left, and the
line took two rows of it, the tools under the words always open. On a phone
(`usePhone`) it is one row, as every phone's own messenger draws it: **+**,
the words, the arrow. The words grow upwards, the plus and the arrow stay at
the foot.

- **The plus** opens the tools as rows with their words: a file, formatting,
  emoji, GIF, @, a task, a doc, and Schedule for later. A row pressed does
  what its button does, with the keys still up. Emoji and GIF open their
  picker in the menu's place, never inside it.
- **The arrow held** for half a second is Schedule for later, as in Slack's
  app: the chevron has no room, and the plus says it in words for whoever
  does not know the hold. The press that ends the hold sends nothing.
- **The choice of how an agent hears it** is its mark alone.
- The formatting row, held files and a held GIF stand over the row, as they
  stand over the words on a laptop.
- A thread's line is the same. **A message being changed keeps its two
  rows**: Cancel and Save need words.
- **Who is typing** is said over the line, in the air between it and the
  history, so nothing stands between the line and the keys.

## Keys

- **Enter sends.** Shift+Enter is a new line — a new paragraph, or a new
  item in a list, and on an empty item out of the list — not a break inside
  one paragraph, so a list started on the second line holds only that line.
- In a **list or a code block** Enter is a new line of that, as in Slack,
  and ⌘Enter sends.
- **Escape** in an empty line gives the bare keys back to the screen
  (`keyboard.md`); with words in it, it keeps them.

## Quoting a message

**Quote** in a message's ⋯ — in a room and in a thread, and in
a phone's sheet — puts that message into the line as a quote, and the
hand after it, ready for the answer:

> **Lee Park** · View message
> the words Lee said

Who said it in bold, and *View message*, a link to the message's own
address — pressed, it
opens the room at the message, lit, its thread open when it is a reply.
A link to this product opens here rather than in a new tab.

Only the words travel. A file, a GIF, a link's card and a quote inside
the quoted message are left behind — a quote is what was said, not a
copy of the message — and a mention in it is written out as `@Lee`
rather than kept as a mention, so quoting somebody's message does not
call in everybody it named. Nothing new on the server: the quote is a
`blockquote` in the body, which every client already draws.

Quoting into a line that already has words puts the quote after them.

**Only the words selected**, when some are: with part of a
message selected, its ⋯ says **Quote selected text**, and that part is
what goes into the line, under the same name and link. As plain lines: a
half of a list or of a code block is not one. A selection that runs out of
the message into the next is not a part of it, and the row says Quote. On
a phone the message is held for its sheet and nothing is selected, so
there it is the whole message.

## A key in the words

A key, a token or a private key in the line is asked about before anything
goes: *Remove it* or *Send anyway*, on a line between the words and the
tools, so the arrow just pressed stays where it was. On a phone it is under
the row. A thread's line, a message being changed and a message being
scheduled ask the same.

## What is not here

Workflow shortcuts, video clips and voice — the task said so, and each is a
product of its own.

## Failure

A message that did not reach the server comes off the screen and its
document goes back into the line whole, formatting and mentions included.
