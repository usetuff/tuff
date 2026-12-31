import { onAMac } from '../data/onAMac.js'
import { onLinuxApp, orList, say } from '../data/words.js'

/**
 * The desktop app's own words in the web client — `ui/Desktop.tsx`,
 * Worded as Slack, Zoom and Linear word their
 * desktop apps' hand-offs: *Open Slack*, *You can close this tab*.
 */
export const MAC = say('desktop', 'MAC', {
  /* `/signin?app_client=desktop`, in the person's own browser. */
  backTitle: 'Back to Tuff',
  backAsk: 'Enter the code Tuff shows on your Mac.',
  backField: 'Code from Tuff',
  backCheck: 'Continue',
  backOnlyHere: 'Only Tuff on your Mac shows this code. Tuff never sends it by email or message.',
  backNotYou: 'If Tuff on your Mac shows no code, or you didn’t start signing in from Tuff, close this tab.',
  backWrong: 'That code doesn’t match. Check Tuff on your Mac and try again.',
  backTooMany: 'Too many tries. Wait a few minutes and try again.',
  backFailed: 'Couldn’t check the code. Check your connection and try again.',
  backRight: 'Code confirmed. Open Tuff to finish signing in.',
  backOpen: 'Open Tuff',
  backNoCode: 'This sign-in can’t continue. Start again from Tuff on your Mac.',
  /* Account, in the app: how its window looks on this Mac. */
  lookHead: 'This Mac',
  glassLabel: 'See-through window frame',
  glassHint: 'The tabs, the top bar and the sidebar show your desktop through them, as Finder’s sidebar does.',
  /* Account → Notifications, in the app: the Mac is the device. */
  thisMac: 'This Mac',
  macNotifications: 'Notifications come through the Tuff app while it’s running, even with its window closed.',
  macShowOne: 'Show me one',
  macProbeTitle: 'Notifications are on',
  macProbeBody: 'This is how Tuff will tell you about new things.',
  macProbeSent: 'Sent. If nothing appeared, notifications for Tuff are off in the Mac’s settings.',
  macSettings: 'Notification settings',
  /* The sign-in in the app, waiting for the browser. */
  waitTitle: 'Continue in your browser',
  waitLine: 'Sign in in the browser window that just opened. Tuff will open again when you’re done.',
  waitCode: 'Your browser will ask for this code. Enter it there.',
  cancel: 'Cancel',
  busy: 'A sign-in is already open in your browser. Finish it there, or try again in a minute.',
  /* The agent's page. */
  runHere: 'Run on this Mac',
  runHereLine: 'Tuff runs this agent for you whenever the app is open. You choose its folder next.',
  runHereInvalid: 'That token doesn’t work any more. Get a new token and try again.',
  runHereBusy: 'Tuff is already adding an agent. Finish that first.',
  orInTerminal: 'Or run it in Terminal',
  runningHere: 'Running on this Mac',
  stoppedHere: 'Added to this Mac · not running',
  failedHere: 'Couldn’t run on this Mac',
  folderHere: (name: string) => `Folder: ${name}`,
  workingOn: (title: string) => `Working on ${title}`,
  /* From the press until the runner's first hello: one line, nothing about what is or isn't here. */
  startingHere: 'Starting on this Mac…',
  /* Only once the runner looked and found none. The names are every AI a person may pick (`offeredNames`). */
  noCliHere: (names: string[]) => `No AI to run agents is on this Mac yet. Install ${orList(names, 'or')}.`,
  installOne: 'How to install one',
  installHow: 'How to install',
  fixHow: 'How to fix',
  /* Which AI the agent uses, picked in the card after Run on this Mac. */
  choiceHead: 'AI it uses',
  choiceLine: 'Its next task runs with the one you choose.',
  lookingHere: 'Looking for AI on this Mac…',
  chosenMissing: (name: string) => `${name} isn’t on this Mac yet. Install it, or choose another.`,
  /* There and not starting: the fix is in help's section on it. */
  chosenBroken: (name: string) => `${name} is installed but won’t start. Reinstall it, or choose another.`,
  stopHere: 'Stop running here',
  /* The agent's Runtime tab, on this Mac: its folders, and whether it asks. */
  mainFolder: 'Main folder',
  mainFolderLine: 'It starts here and follows this folder’s instructions.',
  change: 'Change',
  moreFolders: 'More folders',
  moreFoldersLine: 'It can also read and change files in these.',
  addFolder: 'Add folder',
  removeFolder: (name: string) => `Remove ${name}`,
  foldersFull: 'You can add up to 10 folders.',
  macBusy: 'Finish what Tuff is asking on your Mac first.',
  trustLabel: 'Run commands without asking',
  trustOff: 'It asks before it runs commands.',
  trustOn: 'It runs commands and changes files in its folders without asking first.',
  trustFromFile: 'Set in ~/.config/tuff/runner.json',
  /* Under the main folder and the switch above while a run goes: a change waits for it. */
  afterRun: 'Changes apply after the current run.',
  /* Under the main folder once a new one waits for the run: it takes nothing else meanwhile. */
  waitingForRun: 'It takes no new work until this run ends, 10 minutes at most.',
  /* Whether its runs send their full steps. */
  fullStepsLabel: 'Show full steps',
  fullStepsLine: 'Adds command output, files it reads, edits and its whole reasoning to each run.',
  stopHereLine: 'To run it here again later, you’ll need a new token.',
})

/*
 * Where the computer is not a Mac: in the
 * desktop app on Linux, and on the page a sign-in returns to in a browser
 * that is not on a Mac, since the app that started it is not a Mac's
 * either. Only what names the Mac; the rest is the same.
 */
export const ELSEWHERE = say('desktop', 'ELSEWHERE', {
  backAsk: 'Enter the code Tuff shows on your computer.',
  backOnlyHere: 'Only Tuff on your computer shows this code. Tuff never sends it by email or message.',
  backNotYou: 'If Tuff on your computer shows no code, or you didn’t start signing in from Tuff, close this tab.',
  backWrong: 'That code doesn’t match. Check Tuff on your computer and try again.',
  backNoCode: 'This sign-in can’t continue. Start again from Tuff on your computer.',
  lookHead: 'This computer',
  thisMac: 'This computer',
  macProbeSent: 'Sent. If nothing appeared, notifications for Tuff are off in your system’s settings.',
  runHere: 'Run on this computer',
  runningHere: 'Running on this computer',
  stoppedHere: 'Added to this computer · not running',
  failedHere: 'Couldn’t run on this computer',
  startingHere: 'Starting on this computer…',
  noCliHere: (names: string[]) => `No AI to run agents is on this computer yet. Install ${orList(names, 'or')}.`,
  lookingHere: 'Looking for AI on this computer…',
  chosenMissing: (name: string) => `${name} isn’t on this computer yet. Install it, or choose another.`,
  macBusy: 'Finish what Tuff is asking on your computer first.',
})

const notAMac = typeof window !== 'undefined' && (onLinuxApp() || (!('tuffDesktop' in window) && !onAMac()))

export const DESKTOP: typeof MAC = notAMac ? { ...MAC, ...ELSEWHERE } : MAC
