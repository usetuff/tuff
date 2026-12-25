/**
 * Whether this window is Tuff on one computer, for one person.
 * The app says so before the page
 * runs, so what is for a team is never drawn and taken away again. What one
 * person may not do is the server's to refuse (`SOLO`); this decides only
 * what is drawn. No imports: the site reads files that read this one.
 */
export const solo = typeof window !== 'undefined' && 'tuffLocal' in window
