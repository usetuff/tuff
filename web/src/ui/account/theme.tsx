import { useState } from 'react'
import { LOOKS, type Look } from '../../data/palettes.js'
import { readTheme, writeTheme, type Theme } from '../../data/theme.js'
import { SETTINGS as S } from '../../words/settings.js'
import { Panel, SectionHead } from '../kit.jsx'

/**
 * What the machine says, light, dark, or one of the colour themes —
 * Settings › Preferences.
 *
 * Every one of them drawn, in its own colours, rather than a list of names
 * to try one after another: "Sage" says nothing until it is seen. Still the
 * same answer on the device, changed at once, nothing to save —
 * `data/theme.ts`.
 *
 * Radio buttons under the pictures, so the arrows walk them and a screen
 * reader says which of how many.
 */
const THEMES: { key: Theme; label: string }[] = [
  { key: 'system', label: S.themeSystem },
  { key: 'light', label: S.themeLight },
  { key: 'dark', label: S.themeDark },
  { key: 'sand', label: S.themeSand },
  { key: 'sage', label: S.themeSage },
  { key: 'mint', label: S.themeMint },
  { key: 'violet', label: S.themeViolet },
  { key: 'ember', label: S.themeEmber },
]

export function ThemeChoice() {
  const [theme, setTheme] = useState<Theme>(readTheme)
  return (
    <section className="mt-9 flex flex-col gap-3">
      <SectionHead>{S.appearance}</SectionHead>
      <Panel>
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-col gap-1">
            <span id="theme-label" className="text-base text-ink">
              {S.theme}
            </span>
            <span className="text-sm text-ink-3">{S.themeHint}</span>
          </div>
          <div
            role="radiogroup"
            aria-labelledby="theme-label"
            data-testid="theme"
            data-theme-choice={theme}
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {THEMES.map((t) => {
              const on = t.key === theme
              return (
                <label key={t.key} data-testid={`theme-${t.key}`} className="relative flex min-w-0 cursor-pointer flex-col gap-2">
                  <input
                    type="radio"
                    name="theme"
                    value={t.key}
                    checked={on}
                    onChange={() => {
                      setTheme(t.key)
                      writeTheme(t.key)
                    }}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden
                    className="relative block h-20 overflow-hidden rounded-[var(--r-field)] outline-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--accent)] peer-focus-visible:outline-solid"
                    style={{ boxShadow: on ? '0 0 0 2px var(--panel), 0 0 0 4px var(--accent)' : '0 0 0 1px var(--line)' }}
                  >
                    {t.key === 'system' ? (
                      <>
                        <Window look={LOOKS.light} />
                        <Window look={LOOKS.dark} half />
                      </>
                    ) : (
                      <Window look={LOOKS[t.key]} />
                    )}
                  </span>
                  <span className={`truncate text-center text-sm ${on ? 'font-medium text-ink' : 'text-ink-2'}`}>{t.label}</span>
                </label>
              )
            })}
          </div>
        </div>
      </Panel>
    </section>
  )
}

/** The app in one theme, small: the ground, the sheet on it, two rows and the button. */
function Window({ look, half = false }: { look: Look; half?: boolean }) {
  const line = (width: number, strong = false) => (
    <span className="block h-1 rounded-full" style={{ width, background: look.ink, opacity: strong ? 0.8 : 0.28 }} />
  )
  return (
    <span
      className="absolute inset-0 flex gap-2 pt-3 pl-3"
      style={{ background: look.canvas, clipPath: half ? 'polygon(58% 0, 100% 0, 100% 100%, 42% 100%)' : undefined }}
    >
      <span className="flex w-6 shrink-0 flex-col gap-2 pt-1">
        {line(20, true)}
        {line(16)}
        {line(20)}
        {line(12)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-2 rounded-tl-[8px] p-2" style={{ background: look.chrome }}>
        <span className="flex items-center justify-between">
          {line(24, true)}
          <span className="h-2 w-6 rounded-full" style={{ background: look.accent }} />
        </span>
        {[28, 20].map((w) => (
          <span
            key={w}
            className="flex h-4 items-center gap-1 rounded-[4px] px-1"
            style={{ background: look.card, boxShadow: look.base === 'light' ? '0 1px 2px rgb(0 0 0 / 0.08)' : undefined }}
          >
            <span className="size-2 shrink-0 rounded-full" style={{ background: look.accent }} />
            {line(w)}
          </span>
        ))}
      </span>
    </span>
  )
}
