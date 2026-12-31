/**
 * A Mac's browser. An iPad's Safari says Macintosh too, and is told apart
 * by its touch screen: there is no Mac app to hand a link to there.
 */
export function onAMac(): boolean {
  if (typeof navigator === 'undefined') return false
  const said = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
  const mac = said ? said === 'macOS' : /^Mac/.test(navigator.platform) || /Macintosh/.test(navigator.userAgent)
  return mac && navigator.maxTouchPoints <= 1
}
