import { say } from '../data/words.js'

/**
 * A project's feedback page — `ui/FeedbackPage.tsx`, the settings section in
 * `ui/FeedbackSettings.tsx` and the line on a task that came from it.
 */
export const FEEDBACK = say('feedback', 'FEEDBACK', {
  /* The public page. */
  title: (page: string) => `${page} feedback`,
  askHead: 'Send a request',
  askTitle: 'What would you like?',
  askBody: 'Tell us more (optional)',
  askEmail: 'Your email',
  emailUse: 'We only use your email to confirm your request and tell you about it.',
  send: 'Send',
  sending: 'Sending…',
  sendingAs: (email: string) => `Sending as ${email}`,
  notYou: 'Not you?',
  checkEmail: 'Check your email',
  checkEmailBody: (email: string) => `We sent a link to ${email}. Open it to confirm your request.`,
  sent: 'Request sent',
  sentBody: 'Thanks. The team will see it.',
  another: 'Send another request',
  /* Opened inside the Mac app, which runs no script from anywhere else,
     Cloudflare's check included. */
  inBrowser: 'Open this page in your browser to send a request.',
  openInBrowser: 'Open in browser',
  failed: 'Couldn’t send your request. Try again.',
  missing: 'This page doesn’t exist.',
  missingBody: 'Check the address and try again.',
  unavailable: 'This page isn’t available right now.',
  /* The page a mailed link opens. */
  confirmHead: 'Confirm your request',
  confirmFrom: (email: string) => `From ${email}`,
  confirm: 'Confirm request',
  confirming: 'Confirming…',
  confirmed: 'Request confirmed',
  confirmedBody: 'Thanks. The team will see it.',
  linkGone: 'This link has expired or was already used.',
  backToPage: 'Go to the page',

  /* The project's settings. */
  head: 'Feedback page',
  on: 'Feedback page',
  hint: 'A public page where anyone can send you requests. They arrive as tasks in Triage.',
  address: 'Address',
  addressTaken: 'That address is taken.',
  addressBad: 'Use 3 to 40 lowercase letters, numbers and dashes.',
  name: 'Name',
  intro: 'Intro',
  introHint: 'One line at the top of the page',
  copy: 'Copy',
  copied: 'Copied',
  open: 'Open',
  follow: 'Tell me about new requests',
  addsTriage: 'Turning this on adds a Triage list where requests arrive.',
  noTriage: 'Requests go to your first list. Turn on Triage to review them first.',
  managersOnly: 'Only people who manage this project can change this.',
  couldntSave: 'Couldn’t save. Try again.',

  /* A task that came from the page. */
  askedBy: (email: string) => `Asked on the feedback page by ${email}`,
  asked: 'Asked on the feedback page',
})
