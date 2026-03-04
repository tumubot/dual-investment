import React, { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { calculateAPR } from '../../utils/blackScholes'

const TENORS = [3, 7, 14, 30]

export default function ProductIssuance() {
  const { prices, customProducts, createProduct } = useApp()
  const spot = prices.BTC || 0

  const [form, setForm] = useState({
    type: 'sell_high',
    asset: 'BTC',
    strikePrice: '',
    apr: '',
    tenor: 7,
    maxCapacity: '',
    useAutoAPR: true,
  })
  const [submitted, setSubmitted] = useState(false)

  const liveIV = form.asset === 'ETH' ? (prices.ethIV || 0.75) : (prices.btcIV || 0.65)

  const autoAPR = useMemo(() => {
    if (!spot || !form.strikePrice) return null
    const strike = parseFloat(form.strikePrice)
    if (!strike || strike <= 0) return null
    return calculateAPR(
      spot,
      strike,
      form.tenor,
      form.type,
      liveIV,
      0.03
    )
  }, [spot, form.strikePrice, form.tenor, form.type, liveIV])

  function set(k, v) {
    setForm(prev => ({ ...prev, [k]: v }))
  }

  function handleSubmit(e) {
    e.preventDefault()
    const strike = parseFloat(form.strikePrice)
    const capacity = parseFloat(form.maxCapacity)
    if (!strike || !capacity) return

    const finalAPR = form.useAutoAPR && autoAPR ? autoAPR : parseFloat(form.apr)
    if (!finalAPR) return

    createProduct({
      type: form.type,
      asset: form.asset,
      strikePrice: strike,
      apr: finalAPR,
      tenor: form.tenor,
      maxCapacity: capacity,
      settlementDate: new Date(Date.now() + form.tenor * 24 * 3600 * 1000).toISOString(),
      iv: liveIV,
      strikeMultiplier: strike / (spot || strike),
    })
    setSubmitted(true)
    setTimeout(() => setSubmitted(false), 3000)
    setForm(prev => ({ ...prev, strikePrice: '', apr: '', maxCapacity: '' }))
  }

  const pctFromSpot = form.strikePrice && spot
    ? ((parseFloat(form.strikePrice) - spot) / spot * 100).toFixed(2)
    : null

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-5">
        {/* Form */}
        <div className="card">
          <h2 className="text-sm font-semibold text-app-text mb-4">Issue New Product</h2>

          {submitted && (
            <div className="mb-4 bg-app-green/10 border border-app-green/30 rounded-xl p-3 flex items-center gap-2">
              <div className="w-4 h-4 bg-app-green rounded-full flex items-center justify-center">
                <svg viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="3" className="w-2.5 h-2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
              <span className="text-xs text-app-green">Product created successfully!</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Type */}
            <div>
              <label className="label">Product Type</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { v: 'sell_high', label: '↑ Sell High', sub: 'Covered Call (BTC deposit)' },
                  { v: 'buy_low', label: '↓ Buy Low', sub: 'Cash-Secured Put (USDT deposit)' },
                ].map(opt => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => set('type', opt.v)}
                    className={`border rounded-xl p-3 text-left transition-all ${
                      form.type === opt.v
                        ? 'border-app-accent bg-app-accent/10'
                        : 'border-app-border hover:border-app-muted'
                    }`}
                  >
                    <div className={`text-xs font-bold ${opt.v === 'sell_high' ? 'text-app-red' : 'text-app-green'}`}>
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-app-muted mt-0.5">{opt.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Asset */}
            <div>
              <label className="label">Underlying Asset</label>
              <div className="grid grid-cols-2 gap-2">
                {['BTC', 'ETH'].map(a => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => set('asset', a)}
                    className={`border rounded-lg py-2 text-sm font-semibold transition-all ${
                      form.asset === a
                        ? 'border-app-accent bg-app-accent/10 text-app-accent'
                        : 'border-app-border text-app-muted hover:border-app-muted'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            {/* Strike */}
            <div>
              <label className="label">Target (Strike) Price (USDT)</label>
              <input
                type="number"
                className="input"
                placeholder={spot > 0 ? `Current: $${spot.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : 'Enter strike price'}
                value={form.strikePrice}
                onChange={e => set('strikePrice', e.target.value)}
              />
              {pctFromSpot !== null && spot > 0 && (
                <div className={`text-xs mt-1 ${parseFloat(pctFromSpot) >= 0 ? 'text-app-red' : 'text-app-green'}`}>
                  {parseFloat(pctFromSpot) > 0 ? '+' : ''}{pctFromSpot}% from current spot
                  {form.type === 'sell_high' && parseFloat(pctFromSpot) < 0 && (
                    <span className="ml-2 text-app-red">⚠ Strike below spot for Sell High</span>
                  )}
                  {form.type === 'buy_low' && parseFloat(pctFromSpot) > 0 && (
                    <span className="ml-2 text-app-red">⚠ Strike above spot for Buy Low</span>
                  )}
                </div>
              )}
            </div>

            {/* Tenor */}
            <div>
              <label className="label">Tenor (Days)</label>
              <div className="grid grid-cols-4 gap-2">
                {TENORS.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => set('tenor', t)}
                    className={`border rounded-lg py-2 text-xs font-semibold transition-all ${
                      form.tenor === t
                        ? 'border-app-accent bg-app-accent/10 text-app-accent'
                        : 'border-app-border text-app-muted hover:border-app-muted'
                    }`}
                  >
                    {t}D
                  </button>
                ))}
              </div>
            </div>

            {/* APR */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">APR (%)</label>
                <label className="flex items-center gap-1.5 text-xs text-app-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.useAutoAPR}
                    onChange={e => set('useAutoAPR', e.target.checked)}
                    className="accent-app-accent"
                  />
                  Auto (Black-Scholes)
                </label>
              </div>
              {form.useAutoAPR ? (
                <div className="input bg-app-border/30 cursor-not-allowed flex items-center justify-between">
                  <span className={autoAPR !== null ? 'text-app-accent font-semibold' : 'text-app-muted text-sm'}>
                    {autoAPR !== null ? `${autoAPR.toFixed(4)}%` : 'Enter strike to calculate…'}
                  </span>
                  <span className="text-[10px] text-app-muted">IV={( liveIV * 100).toFixed(1)}%</span>
                </div>
              ) : (
                <input
                  type="number"
                  className="input"
                  placeholder="e.g. 15.5"
                  value={form.apr}
                  onChange={e => set('apr', e.target.value)}
                  step="0.01"
                  min="0.1"
                  max="500"
                />
              )}
            </div>

            {/* Max capacity */}
            <div>
              <label className="label">Max Capacity ({form.type === 'sell_high' ? 'BTC' : 'USDT'})</label>
              <input
                type="number"
                className="input"
                placeholder={form.type === 'sell_high' ? 'e.g. 5' : 'e.g. 100000'}
                value={form.maxCapacity}
                onChange={e => set('maxCapacity', e.target.value)}
                step={form.type === 'sell_high' ? '0.1' : '1000'}
                min="0"
              />
            </div>

            <button type="submit" className="btn-primary w-full">
              Issue Product →
            </button>
          </form>
        </div>

        {/* Custom products list */}
        <div className="card">
          <h2 className="text-sm font-semibold text-app-text mb-4">
            Custom Products ({customProducts.length})
          </h2>
          {customProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="text-app-muted text-sm">No custom products yet</div>
              <div className="text-[10px] text-app-muted mt-1">Use the form to issue new products</div>
            </div>
          ) : (
            <div className="space-y-2 overflow-auto max-h-[500px]">
              {customProducts.map(p => {
                const pctDiff = prices.BTC > 0
                  ? ((p.strikePrice - prices.BTC) / prices.BTC * 100).toFixed(2)
                  : null
                return (
                  <div key={p.id} className="bg-app-hover border border-app-border rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className={`text-xs font-bold ${p.type === 'sell_high' ? 'text-app-red' : 'text-app-green'}`}>
                        {p.type === 'sell_high' ? '↑ Sell High' : '↓ Buy Low'} — {p.asset}
                      </div>
                      <span className="badge-accent">{p.apr.toFixed(2)}% APR</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px]">
                      <div>
                        <div className="text-app-muted">Strike</div>
                        <div className="font-mono text-app-text">${p.strikePrice.toLocaleString()}</div>
                        {pctDiff !== null && (
                          <div className={parseFloat(pctDiff) >= 0 ? 'text-app-red' : 'text-app-green'}>
                            {parseFloat(pctDiff) > 0 ? '+' : ''}{pctDiff}%
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-app-muted">Tenor</div>
                        <div className="font-mono text-app-text">{p.tenor}D</div>
                      </div>
                      <div>
                        <div className="text-app-muted">Capacity</div>
                        <div className="font-mono text-app-text">
                          {p.maxCapacity} {p.type === 'sell_high' ? 'BTC' : 'USDT'}
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] text-app-muted mt-2">
                      Created {new Date(p.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
