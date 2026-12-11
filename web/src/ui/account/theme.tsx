import { useState } from 'react'
import { readTheme, writeTheme, type Theme } from '../../data/theme.js'
import { SETTINGS as S } from '../../words/settings.js'
import { Panel, SectionHead, Segments } from '../kit.jsx'
import { Line } from './line.jsx'

/**
 * Light, dark, or whatever the machine says — Settings › Preferences.
 *
 * It was a glyph in the bar that stepped through the three, and the bar's
 * place went to the door into Settings by decision of 11
 * December 2026: the theme is chosen when a room gets dark, not every hour,
 * and the three side by side say what there is without pressing to find
 * out. Still the same answer on the device, changed at once, nothing to
 * save — `data/theme.ts`.
 */
const THEMES: { key: Theme; label: string; icon: 'contrast' | 'sun' | 'moon' }[] = [
  { key: 'system', label: S.themeSystem, icon: 'contrast' },
  { key: 'light', label: S.themeLight, icon: 'sun' },
  { key: 'dark', label: S.themeDark, icon: 'moon' },
]

export function ThemeChoice() {
  const [theme, setTheme] = useState<Theme>(readTheme)
  return (
    <section className="mt-9 flex flex-col gap-3">
      <SectionHead>{S.appearance}</SectionHead>
      <Panel>
        <Line label={S.theme} hint={S.themeHint} wrap>
          <div data-testid="theme" data-theme-choice={theme}>
            <Segments
              items={THEMES.map((t) => ({ key: t.key, label: t.label, icon: t.icon, testId: `theme-${t.key}` }))}
              value={theme}
              onPick={(to) => {
                setTheme(to)
                writeTheme(to)
              }}
            />
          </div>
        </Line>
      </Panel>
    </section>
  )
}
