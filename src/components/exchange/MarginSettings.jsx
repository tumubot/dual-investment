import React, { useState, useEffect } from 'react'
import { useApp } from '../../context/AppContext'

// ── Slider component ──────────────────────────────────────────────────────────
function Slider({ label, description, value, min, max, step, unit, onChange, accentColor = 'app-accent' }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium text-app-text">{label}</div>
          <div className="text-[10px] text-app-muted mt-0.5">{description}</div>
        </div>
        <div className="text-right">
          <div className={`text-lg font-bold font-mono text-app-${accentColor === 'app-accent' ? 'accent' : accentColor}`}>
            {value}{unit}
          </div>
        </div>
      </div>
      <div className="relative h-5 flex items-center">
        <div className="w-full h-1.5 bg-app-border rounded-full">
          <div
            className="h-full bg-app-accent rounded-full pointer-events-none"
            style={{ width: `${pct}%` }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          className="absolute inset-0 w-full opacity-0 cursor-pointer h-full"
        />
      </div>
      <div className="flex justify-between text-[10px] text-app-muted">
        <span>{min}{unit}</span>
        <span>{max}{unit}</span>
      </div>
    </div>
  )
}

// ── Preview impact table ──────────────────────────────────────────────────────
function ImpactPreview({ products, settings }) {
  // Sample 6 representative products
  const sample = products.slice(0, 6)
  if (sample.length === 0) return null

  return (
    <div className="card">
      <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider mb-3">
        Live APR Preview (first 6 products)
      </h3>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] text-app-muted uppercase tracking-wider border-b border-app-border">
            <th className="text-left pb-2">Product</th>
            <th className="text-right pb-2">Fair APR</th>
            <th className="text-right pb-2">Spread</th>
            <th className="text-right pb-2">Offered APR</th>
          </tr>
        </thead>
        <tbody>
          {sample.map(p => (
            <tr key={p.id} className="border-b border-app-border/30 hover:bg-app-hover/20">
              <td className="py-1.5 text-app-muted">
                {p.type === 'sell_high' ? '↑' : '↓'} {p.asset} {p.strikePrice.toLocaleString()} / {p.tenor}D
              </td>
              <td className="py-1.5 text-right font-mono text-app-muted">{(p.fairAPR ?? p.apr).toFixed(2)}%</td>
              <td className="py-1.5 text-right font-mono text-app-red">-{p.marginSpread ?? settings.marginSpread}%</td>
              <td className="py-1.5 text-right font-mono font-bold text-app-accent">{p.apr.toFixed(2)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Revenue impact estimate ───────────────────────────────────────────────────
function RevenueImpact({ positions, settings }) {
  if (positions.length === 0) return null

  const totalPayout = positions.reduce((acc, pos) => {
    const days = Math.max((new Date(pos.settlementDate) - Date.now()) / 86400000, 0)
    const notionalUSDT = pos.type === 'sell_high'
      ? pos.amount * (pos.entryPrice || 1)
      : pos.amount
    return acc + notionalUSDT * (pos.apr / 100) * (days / 365)
  }, 0)

  const edgeEstimate = totalPayout * (settings.marginSpread / (100 - settings.marginSpread))

  return (
    <div className="card border border-app-green/20 bg-app-green/5">
      <h3 className="text-xs font-semibold text-app-green uppercase tracking-wider mb-3">
        Revenue Impact (Open Positions)
      </h3>
      <div className="grid grid-cols-3 gap-4">
        <div>
          <div className="text-[10px] text-app-muted mb-1">Active Positions</div>
          <div className="text-base font-bold font-mono text-app-text">{positions.length}</div>
        </div>
        <div>
          <div className="text-[10px] text-app-muted mb-1">User Payout Owed</div>
          <div className="text-base font-bold font-mono text-app-red">
            -${totalPayout.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-app-muted mb-1">Est. Margin Edge</div>
          <div className="text-base font-bold font-mono text-app-green">
            +${edgeEstimate.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </div>
        </div>
      </div>
      <div className="mt-2 text-[10px] text-app-muted">
        * Edge estimated from current spread. Actual edge = Deribit Premium − User Payout per position.
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
export default function MarginSettings() {
  const { exchangeSettings, updateExchangeSettings, products, positions } = useApp()

  const [local, setLocal] = useState(exchangeSettings)

  // Keep local in sync if another source updates settings
  useEffect(() => { setLocal(exchangeSettings) }, [exchangeSettings])

  // Apply changes live after 300ms debounce
  useEffect(() => {
    const t = setTimeout(() => updateExchangeSettings(local), 300)
    return () => clearTimeout(t)
  }, [local, updateExchangeSettings])

  const set = (key) => (val) => setLocal(prev => ({ ...prev, [key]: val }))

  const hasChanges =
    local.marginSpread !== exchangeSettings.marginSpread ||
    local.strikeSkew   !== exchangeSettings.strikeSkew   ||
    local.minAPR       !== exchangeSettings.minAPR        ||
    local.maxAPR       !== exchangeSettings.maxAPR

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-app-text">Margin &amp; Pricing Settings</h2>
          <p className="text-xs text-app-muted mt-0.5">
            Changes reprice all 64 products instantly. Open positions are not affected.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasChanges && (
            <span className="badge badge-accent text-[10px]">Unsaved changes</span>
          )}
          <button
            onClick={() => {
              const defaults = { marginSpread: 15, strikeSkew: 0.5, minAPR: 5, maxAPR: 200 }
              setLocal(defaults)
              updateExchangeSettings(defaults)
            }}
            className="btn-secondary text-xs py-1.5 px-3"
          >
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Sliders */}
      <div className="card space-y-6">
        <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider">APR Pricing Controls</h3>

        <Slider
          label="Margin Spread"
          description="Exchange keeps this % from each product's fair APR. Higher = more revenue, lower APR for users."
          value={local.marginSpread}
          min={5}
          max={30}
          step={0.5}
          unit="%"
          onChange={set('marginSpread')}
        />

        <div className="h-px bg-app-border" />

        <Slider
          label="Strike Skew"
          description="Adds extra IV to OTM strikes (volatility smile). Applied per % distance from spot."
          value={local.strikeSkew}
          min={0}
          max={2}
          step={0.1}
          unit="%"
          onChange={set('strikeSkew')}
        />

        <div className="h-px bg-app-border" />

        <div className="grid grid-cols-2 gap-6">
          <Slider
            label="Min APR Floor"
            description="No product can offer below this APR to users."
            value={local.minAPR}
            min={1}
            max={20}
            step={0.5}
            unit="%"
            onChange={set('minAPR')}
          />
          <Slider
            label="Max APR Cap"
            description="Products are capped at this APR regardless of BS output."
            value={local.maxAPR}
            min={50}
            max={500}
            step={10}
            unit="%"
            onChange={set('maxAPR')}
          />
        </div>
      </div>

      {/* Current settings summary */}
      <div className="card">
        <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider mb-3">Current Settings Summary</h3>
        <div className="grid grid-cols-4 gap-4">
          {[
            { label: 'Margin Spread', value: `${local.marginSpread}%`, sub: 'exchange take rate' },
            { label: 'Strike Skew', value: `${local.strikeSkew}%`, sub: 'IV skew per 1% OTM' },
            { label: 'Min APR', value: `${local.minAPR}%`, sub: 'floor for all products' },
            { label: 'Max APR', value: `${local.maxAPR}%`, sub: 'cap for all products' },
          ].map(item => (
            <div key={item.label} className="bg-app-bg rounded-lg p-3 text-center">
              <div className="text-[10px] text-app-muted mb-1">{item.label}</div>
              <div className="text-base font-bold font-mono text-app-accent">{item.value}</div>
              <div className="text-[9px] text-app-muted mt-0.5">{item.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Revenue impact */}
      <RevenueImpact positions={positions.filter(p => p.status === 'active')} settings={local} />

      {/* Live preview table */}
      <ImpactPreview products={products} settings={local} />

      {/* Educational info */}
      <div className="card border border-app-border/50 bg-app-bg/50">
        <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider mb-3">How Pricing Works</h3>
        <div className="space-y-2 text-xs text-app-muted leading-relaxed">
          <div className="flex gap-2">
            <span className="text-app-accent font-mono">1.</span>
            <span><strong className="text-app-text">Fair APR</strong> = Black-Scholes option premium ÷ notional × annualized, using live Deribit IV.</span>
          </div>
          <div className="flex gap-2">
            <span className="text-app-accent font-mono">2.</span>
            <span><strong className="text-app-text">Offered APR</strong> = Fair APR × (1 − Margin Spread%). This is what users see.</span>
          </div>
          <div className="flex gap-2">
            <span className="text-app-accent font-mono">3.</span>
            <span><strong className="text-app-text">Edge</strong> = Deribit Premium − User Payout. Always positive when Margin Spread &gt; 0.</span>
          </div>
          <div className="flex gap-2">
            <span className="text-app-accent font-mono">4.</span>
            <span><strong className="text-app-text">Strike Skew</strong> adds a volatility premium to OTM strikes to reflect real market skew.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
