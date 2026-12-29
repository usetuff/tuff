import { createHmac } from 'node:crypto'

/**
 * What a browser holds once it has given `SITE_PASSWORD`, and what the
 * server's own requests to itself carry (`fromInside`): made from the
 * password, so a new one shuts out everybody who had the old, and the web
 * and the worker agree on it with nothing else shared between them.
 * Its own file because `limits.ts` needs it and `closedSite.ts` needs that.
 */
export const closedSitePass = (password: string): string => createHmac('sha256', password).update('tuff:closed-site').digest('base64url')
