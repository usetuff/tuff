# A sign-in on a new device

Somebody signs in to your account from a browser or a phone you
have not used, and you hear about it on the devices you have: a push, a
line in the bell, a notice the next time a window is open, and a mail. It
only tells. Signing that device out, and changing the password, are the
person's own presses on Account.

## What counts

A **sign-in** is a session made from a credential: a password, Google or
Apple, an email link, a code on a workspace's own domain. Not a refresh,
and not a session made from another one — entering or making a workspace,
leaving one for another, taking an invitation or answering Join while
signed in (`meta.parent`, the session it was made from). Never an agent: an
agent signs in by token and has no device to be told about. Only a person:
an account with an `app_user` row and no `agent` row.

A sign-in is **known** when the browser shows a secret it showed before,
from the same browser id:

- `x-device` is the browser's id for itself, as it always was.
  It is sent with every request and anybody who
  saw one may say it — the data export lists them — so it decides nothing
  here on its own.
- `x-device-key` is new: 32 random bytes the web client makes once and
  keeps in `localStorage` beside the id, through signing out. It is sent
  only to the calls that sign in and to the refresh (`signInHeaders`),
  never with an ordinary request, a sign-out, a reset or the Mac app's
  code. The server keeps only its SHA-256: in `known_device` with the id it
  came with and when it was last seen, and on the session that showed it.
  The Mac app sends the page's own key with its sign-in, the same way. The
  iPhone and iPad app makes its own after 1.5 and keeps it in the Keychain,
  on that device only (`Data/DeviceKey.swift` in the apple repository). Its
  widgets say the same one at their refresh, so their session is the app's
  line and ends with it.

Known is a row for this person with this key's hash and this browser id,
seen in the last year. Anything else is new: no key, a key that is not
32–128 base64url characters, someone else's id with any key, the right key
from another id. A known sign-in moves `seen_at`; a new one remembers its
key, so the next sign-in from there is known.

A browser that was signed in before this shipped is known from its next
refresh: a refresh that carries a key gives it to a session that proved
none, and remembers it — a live refresh token being as good a proof as the
password. A refresh showing a key other than the one its session proved
is not taken at its word.

Except on a workspace's own domain, where a refresh makes no browser known:
a token taken from there would have made its taker's browser one
the whole account knows, and their sign-in at usetuff.com would have sent
no letter.

## What a session proved

"This browser" is never `x-device` alone. Each session carries, written
only by the database and never from what a request says:

- `key_hash`, the key its sign-in showed (or its first refresh, above);
- `sign_in`, the sign-in it descends from;
- `signed_in_at`, when that was.

A refresh carries them on, and so does a session made from another one
(`auth_session_carry`). The sign-in role inserts a session's row column by
column and is not granted these three; only the definers write them, and
only on a row written in the same transaction — never by how recent its
`created_at` is, which is backdated to when the password was checked and
can be minutes old on a slow request. Everything below is decided by them:

- **Hidden from itself.** A note about a sign-in is not shown to the
  sessions that are that sign-in, its line, or proved its key
  (`auth_own_sign_ins`).
- **Cleared by the person's own.** A `signed_in` note may be marked read
  by any session but (`auth_sign_ins_kept`):
  - one that descends from that very sign-in — its own, its line's, or one
    that proved the same key: not from another workspace it enters, not
    from a second sign-in on the same browser;
  - one that descends from a later sign-in, unless that sign-in proved a
    key the person had already known when the note was written
    (`sign_in_notice.known_keys`, the person's keys at that moment): a
    stranger's browser after it, or any keyless sign-in after it.

  So a browser of the person's clears it whenever it signed in: one older
  than the sign-in, or one they had signed in on before it, signed out and
  in again since. A keyless session clears only what was told after it
  signed in: leaving the key out is anybody's to do, so it vouches for
  nothing. A token clears none. Whoever has the password, signing in again
  and again with a key, without one or both, clears nothing of an earlier
  sign-in from a later one, so the first one's note always stays.

  The inbox says `may_read: false` on a note the asking session may not
  clear, and the web client then leaves it as it is: *Mark all as read*
  passes over it, its row has no read button, and the notice does not ask
  about it — nothing is cleared on the screen that the server would put
  back. It stays in the bell.
- **One line each in Account.** A line is the browser id and the key its
  sessions proved; a keyless sign-in that was told as new is a line of
  its own. Somebody saying your browser's id with another key, or none,
  is a separate line marked *New sign-in*, never folded into *This
  device*, and ending it ends only it.
- **Signing out ends one line.** Sign out from a browser ends its own line
  — the sessions it refreshed into and those of the same browser id that
  proved the same key (`auth_end_session`) — never a session that only
  says the same `x-device`.
- **A browser across the change.** A session from before this shipped
  proved no key, so for a moment the same browser is two lines in Account
  — its old keyless session and its first one with a key. That ends at the
  old session's next refresh, which gives it the key and folds it into
  the line.

## Forgetting

- Sign out on a line in Account forgets that line's key.
- Sign out of the others forgets every key but the one the asking session
  proved, and keeps that one known.
- A password set — a reset, a change, the same password again — a second
  factor turned on or off, a new address, or the account taken back from
  whoever held it forgets every browser of the person, whichever path
  wrote it (triggers on `app_user`). A browser still signed in is known
  again at its next refresh, by the key its session proved; one whose
  sessions were ended is new at its next sign-in. A password changed in
  Account goes on to sign out the others, which keeps the asking
  browser's key known: it is the person's own, and stays so.
- Signing out from the browser itself forgets nothing: that is the person
  leaving, not the person saying it was not them.

## Who hears, and how

A new sign-in writes one `sign_in_notice` row, in the transaction that
writes its session: the two commit together, or the sign-in fails. The
notes, their pushes and the mail follow once it has committed; a fault in
any of them is logged as an error, and leaves the sign-in recorded and
flagged in Account. Under the cap:

- **The bell.** A note, reason `signed_in`, in each workspace of the
  person's other live sessions — every one but the sign-in's own and those
  that proved its key. `what` is the device and the country, *Chrome on
  Mac · France*.
- **A push**, through the worker as every note is, through quiet hours, and
  even after the note is read in a browser. Its devices are taken when the
  note is written (`sign_in_push`): the browsers with notifications on, and
  the phones and Macs live by a session that is not the sign-in's own. They
  are copied, not pointed at — a phone's row goes with its last session, so
  signing everybody else out at once would otherwise take them away before
  the worker comes. The copies go once the note is pushed
  (`notification_sent`), and the worker sweeps any left after a day. The
  push opens Settings → Security (`/:ws/account` settles there).
- **The notice.** A window that is open, or opens next, shows a card at the
  foot's corner over the screen: *New sign-in to your account*, the device,
  the place and the time, and two buttons. *It was me* reads the notes.
  *This wasn't me* reads them and opens Settings → Security, with that sign-in first
  in the device list. Shown while there is an unread `signed_in` note from
  the last seven days that this window may read.
- **A mail**, to a person whose account is over an hour old (a sign-up's
  first sign-in is not news): the device, the place, the time in their
  zone, and a link to Account. It is security mail, like the one a
  changed password sends: it goes whatever the day's email
  (`email_digest`) says, which is about what somebody missed, not about
  who is in their account — a call to overrule. With or
  without anybody else signed in to hear: for somebody with one device,
  the mail is the only word.

**Account → Signed in** marks a line whose sign-in was told in the last
seven days (`new_sign_in` on `GET /api/sessions`), puts it first above this
device, shows its Sign out without the pointer on it, and says under the
list what to do: sign that device out, and change the password, with a
button that brings the password row to hand.

## What is guaranteed, and what is best effort

Guaranteed, against somebody who has the password and signs in:

- **The record.** The `sign_in_notice` row, written in the transaction
  that writes the session, however long the request took; and the line
  flagged in Account for a week.
- **The push.** The devices are copied with the note, so nothing the new
  session does — signing everyone out, reading the note, ending lines,
  saying another browser's id — takes them away. The worker sends within
  its next pass.
- **The mail**, within its caps: decided and stamped in the same request.
  It is sent from that request, at once; the server has no mail queue, so
  a mail service down at that moment loses it, as it does every other
  letter the server sends.

Best effort:

- **The bell and the notice** can be marked read from a session older
  than the sign-in or from a browser known before it: the person's own,
  or an earlier one of whoever has the password. Never by the sign-in
  itself, anything made from it, or a stranger's browser after it.
- **An app that sends no key** — the iPhone's up to 1.5, and Android's.
  Signing in again there is a new keyless sign-in, so it cannot clear the note about its own earlier
  sign-in; a browser of the person's, or a session older than it, can.
  The push and the mail are not touched by reading.
- **Web push for the browser that signed in.** A browser's subscription
  carries no id: a browser that had notifications on before and signs in
  anew (its key forgotten) is pushed its own sign-in.

## What it says, and from what

The device is said in fixed words only: a browser out of a short list
(Chrome, Safari, Firefox, Edge, Opera, Samsung Internet, the Tuff app) on a
system out of a short list (Mac, Windows, Linux, iPhone, iPad, Android,
ChromeOS), or *Unknown device*. The iPhone and iPad app up to 1.5 did not
name its device, only the system's networking, so it is said as *Tuff app on
iPhone/iPad*: it was said as a Mac until 26 December 2026, and a person's own
phone read as somebody at their desk. Later ones say which they are
(`Tuff/1.6 (iPhone)`), and so does the desktop app at a sign-in through the
browser, which said nothing and was an *Unknown device*. Nothing the browser wrote reaches a note,
a push or a mail, so a user agent cannot put words, links or a length on
somebody's lock screen.

The place is the country, and only from `CF-IPCountry` on a request proven
to come through our own Cloudflare — the header is anybody's to send
otherwise — named in the person's language by `Intl.DisplayNames`. No city,
no lookup service. Without it the line is the device alone.

## Caps

Everything under one advisory lock a person, so two sign-ins at once
cannot both pass a cap with one place left:

- told (notes, so pushes): ten sign-ins an hour a person, counting only
  the sign-ins whose notes reached a workspace — sign-ins nobody was there
  to hear of spend nothing; past that the sign-in is still recorded, and
  flagged in the device list;
- mailed: three an hour and ten a day a person.

Somebody who knows only an address cannot set it off: it takes a correct
password or a provider's sign-in. Somebody who has the password can sign
in again and again, and the caps are what keeps that from becoming a mail
flood. `sign_in_notice` rows go after ninety days, `known_device` rows
after a year unseen, `sign_in_push` copies after a day.

## Not done

- **The native apps send no key yet**, so every sign-in from them is new,
  and they do not know the reason: they say it as *new activity* and open
  the address they are given, `/:ws/account`. They need to send
  `x-device-key` (kept in the keychain) on sign-in and refresh, name the
  reason, and read `new_sign_in`. Until then an app signed in again cannot
  clear what was told of its earlier sign-in.
