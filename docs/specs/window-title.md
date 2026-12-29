# The window's title

The tab says where you are, the way Linear's does — `Loops › My loops`
there, here:

- a project and its tool: `Acme rebrand › Tasks`, `Acme rebrand › Chat`;
- a task open: its handle and title, `ACM-41 Homepage hero, second pass`;
- a room from the sidebar: `# acme-rebrand-main`, or the person a direct
  conversation is with;
- the members screen, and the person on it: `Members › Robin`;
- My tasks, Projects, Settings, Notifications by their names.

No product name after it: the icon beside the title already says which
product, and a tab is narrow — what is cut off should be the product's name,
not the place.

Two writers, one store (`data/title.ts`): the shell says the place and an
open task says itself, and the task wins while it is open. Kept in one place
because effects run child first — written separately, the shell's title
would overwrite the task's the moment both changed together.

## The icon

The icon beside the title is the place's mark, as the sidebar draws it:
the open project's (its glyph in its colour on a wash of that colour, or
its picture) inside a project. Anywhere else it is what the brand says: a
branded workspace's mark, or Tuff's, since the
workspace's own mark on the tab is a paid plan's. A tab whose icon is
the project's is found by colour before it is read. The Mac app's strip draws
the same icon before each tab's name.

A mark is an SVG written into the address, and a picture is drawn onto a
canvas and read back as a 32-pixel PNG, so both are `data:` addresses — the
one kind the Mac app's strip takes. A picture that cannot be read back is
the generated mark in its place. The colours are the theme's, so the icon
is drawn again when the theme turns. The unread dot is drawn
over whichever mark it is.

One place decides it, beside the title (`TabMark`, `ui/app/shell.tsx`,
`data/tabMark.ts`), and the link is set only when the mark is a different
one: the same mark is the same address, so moving between a project's tools
changes nothing and nothing flickers. Signed out, or on a public page, it
is a branded workspace's mark or Tuff's, as before.
