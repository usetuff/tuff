import { say } from '../data/words.js'

/** A document, opened — `ui/FileDetail.tsx`. */
export const FILE_DETAIL = say('fileDetail', 'FILE_DETAIL', {
  back: 'Back to Files',
  /* What a document wears — `docs/specs/docs.md`, "A document's mark". */
  changeLook: 'Change icon and colour',
  itsIcon: 'Icon',
  itsColour: 'Colour',
  ownLook: 'Default',
  /* Following it. As a task's pill says it. */
  subscribe: 'Subscribe',
  subscribed: 'Subscribed',
  gone: 'This document isn’t available. It may have been deleted, or it’s in a project you’re not on.',
  version: (n: number) => `Version ${n}`,
  /* In the PDF's line of facts, after the author. */
  versionFact: (n: number) => `version ${n}`,
  unsaved: 'Couldn’t save. Try again — your changes are still here.',
  /* Written together, with the connection down. */
  offline: 'Offline. Your changes will save when you reconnect.',
  full: 'This document is too large to add more. Remove something to keep writing.',
  outOfDate: 'This page is out of date. Reload to keep editing.',
  more: 'More',
  linkCopied: 'Link copied',
  publicLinkCopied: 'Public link copied',
  couldNotCopy: 'Couldn’t copy link',
  noLongerShared: 'No longer shared',
  couldNotShare: 'Couldn’t change sharing',
  copyLink: 'Copy link',
  /* A link's address, changed on its screen — `docs/specs/docs.md`. */
  changeLink: 'Change',
  linkAddress: 'Link address',
  linkNeedsHttp: 'Use an address that starts with http:// or https://.',
  couldntChangeLink: 'Couldn’t change the address. Try again.',
  shareToWeb: 'Share to web',
  copyPublicLink: 'Copy public link',
  /* Who a document is for. As Notion and
     Google Docs say it: Publish, Share, Only you. */
  publish: 'Publish',
  draftOnlyYou: 'Only you can see this draft',
  /* Pictures it shows that were put in before it was private. */
  loosePictures: 'Pictures added before it was private are still visible to the project.',
  whoCanSee: 'Who can see it',
  everyoneOnProject: 'Everyone on the project',
  /* The two halves of the panel's choice, short enough for one line each. */
  wholeProject: 'Whole project',
  chosenPeople: 'Chosen people',
  /* Under an agent in the list of who can see it: whose agent it is. */
  agentOf: (name: string) => `${name}’s agent`,
  onlyYou: 'Only you',
  sharedWith: (n: number) => (n === 1 ? 'Shared with 1 person' : `Shared with ${n} people`),
  draft: 'Draft',
  /* A document named somewhere it is not seen: its chip, with no name. */
  privateDocument: 'Private document',
  published: 'Published',
  accessSaved: 'Saved',
  couldNotPublish: 'Couldn’t publish. Try again.',
  /* Who may change it. As Notion says it:
     Can edit. Its author reads Only me; anybody else reads whose it is. */
  whoCanEdit: 'Who can edit',
  editorsAll: 'Everyone who can see it',
  editorsOnlyMe: 'Only me',
  editorsOnly: (name: string) => `Only ${name}`,
  canEdit: 'Can edit',
  /* The one line under the choice: what each answer leaves in place. */
  alwaysEdit: 'The owner and the project’s managers can always edit.',
  anyoneCanEdit: 'Anyone who can see it can edit it.',
  forAgentsOnlyAuthor: 'Marked for agents, so it starts with only its author able to edit.',
  agentsCanEdit: 'Agents on the project can edit it too.',
  /* Written by an agent and marked for agents: it is not counted as its
     author. */
  agentAuthorPicked: 'Written by an agent, which can edit it only if you pick it.',
  couldNotSaveEditors: 'Couldn’t save who can edit. Try again.',
  /* To a reader who may not change it, in the bar over it. */
  onlyCanEdit: (name: string) => `Only ${name} can edit`,
  othersCanEdit: (name: string, n: number) => (n === 1 ? `${name} and 1 other can edit` : `${name} and ${n} others can edit`),
  /* The project's instructions for agents.
     The switch on the ⋯ menu, the label by the title and in Docs, and
     what is said beside the menu after a press. */
  forAgents: 'For agents',
  agentsReadThis: 'Agents on this project read this first',
  /* A second document marked is a skill. */
  agentSkill: 'Agent skill',
  agentsReadWhenNeeded: 'Agents read this when a task needs it',
  noLongerForAgents: 'No longer for agents',
  couldNotForAgents: 'Couldn’t change it. Try again.',
})
