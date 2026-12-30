import type { ReactNode } from 'react'
import { say } from '../data/words.js'

/** Following an invitation — `ui/Join.tsx`. */
export const JOIN = say('join', 'JOIN', {
  docTitle: 'Join — Tuff',
  /* An invitation into a workspace that wears its own name. */
  docTitleIn: (workspace: string) => `Join — ${workspace}`,
  couldntJoin: 'Couldn’t join. Try again.',
  enterAll: 'Enter your name, email and password.',
  codeMismatch: 'That code didn’t match.',
  /* Signed in with an address nobody has proved yet. */
  confirmFirst: 'Confirm your email first. Open the link we sent you to choose a password, then join.',
  /* The same, on your own server with no mail set up. */
  confirmFirstNoMail:
    'Your email isn’t confirmed, and this server can’t send email yet. Ask the server’s owner to set up email, or to invite you again.',
  noLonger: 'This link is no longer valid',
  noLongerBody: 'It was already used, it expired, or it was cancelled. Ask the person who invited you for a new one.',
  theWorkspace: 'the workspace',
  alreadyIn: (where: string) => `You’re already in ${where}`,
  signedInAnd: (name: string, where: string) => `You’re signed in as ${name}, and ${where} is one of your workspaces.`,
  open: (where: string) => `Open ${where}`,
  join: (where: string) => `Join ${where}`,
  signedInAs: (name: string, email: string) => `You’re signed in as ${name} (${email}).`,
  sentTo: (email: string) => `This invitation was sent to ${email}.`,
  joining: 'Joining…',
  anotherAccount: 'Use another account',
  /* A link sent to nobody in particular: the page asks for an email, and the
     invitation goes to it. */
  byEmail: 'Enter your email. We’ll send you a link to join.',
  sendLink: 'Send link',
  enterEmail: 'Enter your email.',
  sentToOpen: (email: ReactNode) => <>We sent a link to {email}. Open it to join.</>,
  linkLasts: 'Can’t find it? Check your spam folder, or send another.',
  signInJoin: 'Sign in and join',
  enterBoth: 'Enter your email and password.',
  linkInstead: 'Get a link by email',
  notSignedIn: 'That email and password didn’t work. Join with the link we sent, or try again.',
  newOrNot: 'New to Tuff? Choose a password. Already have an account? Use its email and password.',
  yourName: 'Your name',
  email: 'Email',
  code: 'Code from your app, or a recovery code',
  joinButton: 'Join',
})
