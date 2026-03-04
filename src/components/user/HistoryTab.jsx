import React, { useState } from 'react'
import { useApp } from '../../context/AppContext'

export default function HistoryTab() {
  const { history, prices } = useApp()
  const [filter, setFilter] = useState('all')

  const filtered = history.filter(h => {
    if (filter === 'exercised') return h.status === 'exercised'
    if (filter === 'expired') return h.status === 'expired'
    return true
  })

  const totalPnL = history.reduce((sum, h) => {
    // Estimate PnL: credit value at current price vs initial deposit value
    if (!h.settledPrice) return sum
    const depositUSD = h.type === 'sell_high' ? h.amount * h.entryPrice || h.amount * h.settledPrice : h.amount
    const creditUSD = h.creditAsset === 'USDT' ? h.creditAmount : h.creditAmount * prices.BTC
    return sum + (creditUSD - depositUSD)
  }, 0)

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="w-12 h-12 bg-app-card rounded-xl border border-app-border flex items-center justify-center mb-4">
          <svg viewBox="0 0 24 24" fill="none" stroke="#8A9BB0" strokeWidth="1.5" className="w-6 h-6">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
          </svg>
        </div>
        <div className="text-sm text-app-muted">No settlement history</div>
        <div className="text-xs text-app-muted mt-1">Settled positions will appear here</div>
      </div>
    )
  }

  return (
    <div>
      {/* Summary */}
      <div className="grid grid-cols-4 gap-3 mb-4">
        {[
          { label: 'Total Settled', value: history.length, suffix: '' },
          { label: 'Exercised', value: history.filter(h => h.status === 'exercised').length, suffix: '' },
          { label: 'Expired', value: history.filter(h => h.status === 'expired').length, suffix: '' },
          {
            label: 'Est. PnL (USDT)',
            value: totalPnL >= 0 ? `+$${totalPnL.toFixed(2)}` : `-$${Math.abs(totalPnL).toFixed(2)}`,
            suffix: '',
            isValue: true,
            positive: totalPnL >= 0,
          },
        ].map(s => (
          <div key={s.label} className="card">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">{s.label}</div>
            <div className={`text-lg font-bold font-mono ${
              s.isValue ? (s.positive ? 'text-app-green' : 'text-app-red') : 'text-app-text'
            }`}>
              {s.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filter */}
      <div className="flex gap-2 mb-3">
        {['all', 'exercised', 'expired'].map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={f === filter ? 'tab-active' : 'tab-inactive'}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-auto">
        <table className="w-full min-w-[800px]">
          <thead>
            <tr className="border-b border-app-border">
              {['Type', 'Asset', 'Deposit', 'Target', 'APR', 'Fixing Price', 'Settlement', 'Credit', 'Outcome'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(pos => {
              const isExercised = pos.status === 'exercised'
              const isSellHigh = pos.type === 'sell_high'
              return (
                <tr key={pos.id} className="border-b border-app-border hover:bg-app-hover/50 transition-colors">
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold ${isSellHigh ? 'text-app-red' : 'text-app-green'}`}>
                      {isSellHigh ? '↑ Sell High' : '↓ Buy Low'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-app-muted">{pos.asset}</td>
                  <td className="px-4 py-3 text-xs font-mono text-app-text">
                    {isSellHigh
                      ? `${pos.amount.toFixed(6)} BTC`
                      : `$${pos.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-app-text">
                    ${pos.strikePrice.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-app-accent">
                    {pos.apr.toFixed(2)}%
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-app-text">
                    {pos.settledPrice ? `$${pos.settledPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-app-muted">
                    {pos.settledAt
                      ? new Date(pos.settledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono font-semibold text-app-green">
                    {pos.creditAsset === 'USDT'
                      ? `$${pos.creditAmount?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `${pos.creditAmount?.toFixed(6)} BTC`}
                  </td>
                  <td className="px-4 py-3">
                    <span className={isExercised ? 'badge-red' : 'badge-green'}>
                      {isExercised ? 'Exercised' : 'Expired'}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
