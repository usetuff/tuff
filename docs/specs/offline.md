# Offline

What a window shows when the server cannot be reached.

## What it was

The browser's "You're offline" page. The service worker kept nothing, so
there was no app to open; and when there was a page, a failed `/me` was
read as a session that had ended and the sign-in was drawn — which cannot
work either. Every screen already kept its last answer in memory
(`data/memory.ts`), but only for the life of the tab.

## What it is

**Reading, not writing.** A window opened with no connection is the app,
drawing what this device last loaded for this account in this workspace,
and the top bar says Offline. Nothing else changes: a change made while
offline fails the way a change fails when the server refuses it. Queuing
writes to send later is a different thing — an order of operations, a
merge, a way back — and it is the part the rebuild removed. It is not done here.

**The files.** `public/sw.js` keeps the page and every hashed file of its
build, found by following what each bundle says it loads: the page names
its entry, and the entry names the app and every screen fetched later.
The app is not inside the entry since the landing stopped downloading it,
so keeping only what the page named left
the app out, and a window opened offline was a blank page. The page is
fetched from the network first, every time — a deploy is seen on the next
load — and the kept copy is used only when the network does not answer
within four seconds. A bundle never changes under its name, so the kept
one is the file. What the old build had that the new one does not is
deleted, so one version of the app is kept, not every one. The worker is
registered only where the app is drawn: keeping every file of the build
from the landing would download the app for a reader of the site, so a
page of the site with no session lets go of one registered before.
`/api`, `/auth` and the socket are never answered by the worker, and nothing
of them is kept. One kind of request it passes on itself: a write that has to
outlive its page (`keepalive` — the last words of a description or a document,
a sign-out). Chrome sends a page's requests on as the page's own when a worker
leaves them alone, and drops them with the page: of 24 descriptions left the
moment they were typed, 8 never reached the server. Sent by the worker, all
24 did.

**The answers.** `remember()` also writes to IndexedDB, a second after the
last answer to the same question, under `<actor>:<workspace>`. They are
read back only when a request could not be sent at all (`Unreachable` in
`data/api.ts`) — a server that answers, even with an error, is not
offline. With a connection the server's answer is the only one drawn.
Signing out deletes them — which it said and did not do: `forget()` was
written for it and called by nothing, so the next person on a shared
machine was drawn the last one's sidebar, inbox and searches, and IndexedDB
kept what they had read. Signing out, or a session ended from elsewhere,
now waits for the copy to be cleared, removes everything else kept
about them ("What goes when somebody leaves", below), drops this device's push subscription, asks the browser
to drop the files it cached (`Clear-Site-Data: "cache"` on `/auth/logout`),
and starts the page again at `/signin`. Removed from the workspace, the
same happens and the sign-in says why — `removing-someone.md`, "On their
devices".

**What the worker keeps is the page and nothing else.** A file opened in
its own tab, a frame or a window is a navigation too, and the worker kept
any navigation that answered as the page — a PDF became what every address
opened to offline, for whoever came next. `/api`, `/auth`, `/ws`, `/hooks`
and `/health` are left to the network whatever the request, only a
`text/html` answer is kept, and the cache is `shell-v3` so a v2 that held a
file is thrown away.

`/me`, the projects, the people, the rooms and the inbox are kept together
as `shell`, because they are the frame every other screen is drawn into. A
window opened offline with nothing kept for whoever was last signed in
says so in a line instead of drawing an empty app.

**Unreachable is not refused.** A loader that blanked its screen on any
error now keeps it when the server could not be asked (`unlessOffline`):
a column list emptied because the train went into a tunnel is the screen
lying about the work. An attachment that cannot be fetched says "not
available offline", not "no longer here", and asks again when the
connection is back.

**Coming back.** The browser's `online` event, or any request that gets an
answer, clears the indicator, reloads the frame and asks every screen
again — the same refetch a reload does.

## What goes when somebody leaves

Everything about them, by every way out: signing out, the account deleted,
a workspace left, a session ended or somebody removed from elsewhere. One
clear-out does it (`wipe` in `data/api.ts`), and deleting an account did not
call it: the session went and every task, message and draft read there
stayed on the disk. Deleting signs out as the button does now.

- **What stays is listed, not what goes** (`data/device.ts`). The list is how
  the window is set up — the theme, the language, the sound, the widths,
  which columns a list draws — and the browser's own name for itself. All
  the rest goes, a key nobody thought about included. It was what began with
  `tracker:`, and a dozen keys did not: how each project was last looked at,
  which of its columns were folded, whose documents were shown, the emoji
  somebody used most.
- **Nothing is written after it.** The page lives on for a moment: `/me`
  answers late, the numbers waiting their half second come due, a screen
  draws once more, and each put a little back. Whatever is about a person is
  written through `keepHere`, which writes nothing from the clear-out until
  the page is loaded again or somebody signs in on it. A renewal of the
  session is not somebody signing in. A test names the files that may write
  past it.
- **Every tab.** An end is told to the others (`session:left`, a key that
  exists only as the event), and each it ends clears itself and goes to the
  sign-in. They held the session until a request was refused, wrote back
  what had been taken, and closed first left it there for good. Signing out
  ends every session of that person in this browser made up to then; a
  refusal ends the one refused, in every tab that holds it.
- **Which sign-in, not only whose.** A session carries when this browser
  signed in to it (`since`), through every renewal. A tab that slept through
  a sign-out hears of it after they have signed in again, and goes on in the
  new session instead of ending it.
- **Only what is this tab's.** Another session may be the one kept by the
  time a tab is refused or signed out: another workspace's, or somebody
  else's. That one, and what it kept, stays. And a tab whose own session is
  good puts it back when another's end takes the kept one away.
- **An answer to somebody who has signed out is dropped.** A workspace
  switched to a moment before signing out answered after it, and signed them
  in again. After a refusal it is not dropped: it may bring the next
  workspace's session.
- **One account in another's place** — an invitation taken with another
  account, a link confirmed — clears the first. What was left on the disk
  goes as soon as `/me` says whose browser it is, and that covers a page
  closed before its clear-out was done.
- **Leaving a workspace is not leaving.** The person stays signed in: the
  answers, drafts and rooms go, as before, and how they look at the other
  workspaces' projects stays. The next one's session is set first and the
  clear-out is last, so nothing is written between.

## What is not kept

What was never opened on this device; a task's own screen beyond what the
list shows; pictures and files (their addresses are signed and short-lived,
and the bytes are not stored). Search needs the server.

## Said across the top of the window

The top bar's "Offline" pill was one control among five, the size of a
search button, and easy to read past — and a list that looks live and is
ten minutes old is the thing worth being told about. It is a band across
the very top of the window now, above everything, on every page the app
draws — the workspace, signing in, an invitation — and the pill is gone, so
it is said in one place.

- **Offline**: a band of twenty-eight pixels in the ground of the window,
  "You're offline — showing what this device last loaded. Changes won't be
  saved until you're back." It pushes the window down rather than covering
  its top bar, so nothing under it is hidden.
- **Back**: when the connection returns the band says "Back online" in green
  for two seconds and folds away — the moment somebody can trust the screen
  again is worth a word too.
- It appears and goes in one frame, with the window moving down and back
  by its height: a band sliding while the whole window resizes under it was
  two motions for one fact.

## What a device keeps

The lists and the shell are one answer each and are kept whole. What is
about one thing — a task, a document, a post, a person, a room's messages —
is kept for the last sixty in memory and the last hundred and twenty on the
disk, the oldest let go as new ones come (`data/memory.ts`). On the disk each
kind has its own share of those: forty tasks, forty answers about rooms (the
messages and the people of twenty), twenty weeks of a calendar, twenty of
everything else. Counted together, a person with more than a hundred tasks
had them all written by My Tasks at every start and no room left: the chat
opened empty after each reload. At a start only
the lists and the shell are read back; the rest is read when the server
cannot be reached. Kept without a bound, a phone that had opened a few
hundred tasks and documents read every one back at every start, and Safari
ended the tab, and ended it again on reload, on a board that held none of it.
