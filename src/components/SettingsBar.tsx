import { useEffect, useState } from 'react'
import { compact, parseCoins } from '../lib/format'
import { LIQUIDITY_OPTIONS, RELIST_OPTIONS, type ScoreSettings } from '../lib/score'

interface Props {
  settings: ScoreSettings
  onChange: (s: ScoreSettings) => void
}

/** Tax goes down with the Bazaar Flipper community shop upgrades. */
export const TAX_OPTIONS = [
  { value: 0.0125, label: '1.25%' },
  { value: 0.01125, label: '1.125%' },
  { value: 0.01, label: '1%' },
]

export function SettingsBar({ settings, onChange }: Props) {
  // keep the raw text around so "10" doesn't get reformatted while typing "10m"
  const [budgetText, setBudgetText] = useState(compact(settings.budget))
  useEffect(() => setBudgetText(compact(settings.budget)), [settings.budget])

  const commitBudget = () => {
    const n = parseCoins(budgetText)
    if (n && n > 0) onChange({ ...settings, budget: n })
    else setBudgetText(compact(settings.budget))
  }

  return (
    <div className="settings-bar">
      <label className="inline-field">
        <span className="field-label">Budget</span>
        <input
          className="input num"
          value={budgetText}
          onChange={(e) => setBudgetText(e.target.value)}
          onBlur={commitBudget}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="Budget"
          size={6}
        />
      </label>
      <label className="inline-field">
        <span className="field-label">Tax</span>
        <select
          className="input"
          value={settings.tax}
          onChange={(e) => onChange({ ...settings, tax: Number(e.target.value) })}
          aria-label="Tax"
        >
          {TAX_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label
        className="inline-field"
        title="How strongly the screener prefers items that trade a lot. Thin items fill slowly and get pumped more."
      >
        <span className="field-label">Favor volume</span>
        <select
          className="input"
          value={settings.liquidity}
          onChange={(e) => onChange({ ...settings, liquidity: Number(e.target.value) })}
          aria-label="Favor volume"
        >
          {LIQUIDITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label
        className="inline-field"
        title="How often you relist when someone beats your price. Never: you place each order once and wait, so the screener looks for items where competitors don't bury you. Otherwise, the less often you check, the more it avoids items where people keep beating you."
      >
        <span className="field-label">Check every</span>
        <select
          className="input"
          value={settings.relistMinutes}
          onChange={(e) => onChange({ ...settings, relistMinutes: Number(e.target.value) })}
          aria-label="Check orders every"
        >
          {RELIST_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="inline-field" title="How much of each item's hourly volume you expect to fill">
        <span className="field-label">Vol share</span>
        <input
          className="input num"
          type="number"
          min={1}
          max={100}
          value={Math.round(settings.share * 100)}
          onChange={(e) => {
            const v = Math.min(100, Math.max(1, Number(e.target.value) || 1))
            onChange({ ...settings, share: v / 100 })
          }}
          aria-label="Volume share percent"
          style={{ width: 56 }}
        />
        %
      </label>
    </div>
  )
}
