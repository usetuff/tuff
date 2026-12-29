# Editing and deleting a message

"Messages need to be deletable and editable, attachments too."

## Edit

Your own messages, and nobody else's: a message is speech with a name on
it, and rewriting somebody's words leaves their name under yours — the
rule comments already follow (`comments.md`), without even the owner's
exception, because a room has no "running the project" reason to change
what someone said.

Under the pointer, the card on the message has a ⋯ with **Edit message**.
The message turns into its own line, in place, with what it said in it —
formatting, mentions and all — and the files it carries as tiles above,
each with a bin. The clip adds more, in a project's room. **Enter or Save**
keeps it, **Escape or Cancel** leaves it as it was. An edited message says
"(edited)" beside its time.

An edit tells nobody. A mention added in an edit is not a new message, and
an inbox that lights up for every typo fixed is one people stop reading.

A key put into it is asked about before it is kept, and one it already held
is not.

## Delete

Your own messages; and in a project's room, anybody's for whoever may
change what is said there — the owner, and whoever runs the project
(`content.edit.said`). A direct conversation has nobody running it: there,
only your own.

**Delete message** asks once, inside the same menu — "Delete this message
for everyone?" — because unlike a room it cannot be taken back from the
screen. It is soft on the server, like everything, and the clear-out takes
it after thirty days.

A deleted message with answers under it stays as a line — "This message was
deleted." — so the thread still has something to hang off; without
answers it is gone. Its words, files and reactions go with it: the line
carries nothing of what it said.

## Taken back as it is sent

The wrong room, or Enter pressed too soon, is seen the moment the
message lands. **⌘Z in the empty line** (Ctrl+Z off a Mac) within ten
seconds of sending takes that message back: it goes from the room for
everybody, and its words, its GIF and its files are in the line again, as
they were. In a room and in a thread. Ten seconds is how long a delete's
Undo lasts, and how long a direct message waits before it may
be pushed — so one taken back in time rings nobody's phone.

It is not Delete under another key. A deleted message was said: the note it
left in an inbox stays, and the file it brought is deleted with it. A
message taken back was not meant: `POST /api/messages/:id/unsend` takes the
unread notes with it (`message_unsend`, migration 546) and leaves the files
loose, to go with the words when they are sent again. A mention is pushed
at once and a push that has left cannot be recalled; opened, it finds the
room without the message. An agent the message woke has begun, and finds it
gone as it does after a delete.

There is no toast: one under every message sent would be on the screen all
day. With anything typed since, ⌘Z is the line's own undo. Only the last
message, and only from the line it was sent from: a room left and come back
to has nothing to take back, and there the ⋯ menu's Delete is the way.

Nor is it the reversibility of everything: it is
one's own message deleted, for as long as nobody has done anything with it.

## On the wire

`PATCH /api/messages/:id { body }` and `DELETE /api/messages/:id`. Both
travel round the room's socket. `edited_at` is set by the edit. A deleted
message is listed only while it has replies, with `body: null` and
`deleted: true`.
