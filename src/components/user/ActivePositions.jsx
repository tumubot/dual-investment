import React, { useState, useEffect } from 'react'
import { useApp } from '../../context/AppContext'
import { projectedPayout } from '../../utils/products'

function useCountdown(targetDate) {
  const [remaining, setRemaining] = useState('')

  useEffect(() => {
    function update() {
      const diff = new Date(targetDate).getTime() - Date.now()
      if (diff <= 0) { setRemaining('Settling…'); return }
      const d = Math.floor(diff / 86400000)
      const h = Math.floor((diff % 86400000) / 3600000)
      const m = Math.floor((diff % 3600000) / 60000)
      const s = Math.floor((diff % 60000) / 1000)
      if (d > 0) setRemaining(`${d}d ${h}h ${m}m`)
      else if (h > 0) setRemaining(`${h}h ${m}m ${s}s`)
      else setRemaining(`${m}m ${s}s`)
    }
    update()
    const t = setInterval(update, 1000)
    return () => clearInterval(t)
  }, [targetDate])

  return remaining
}

function PositionRow({ position, btcPrice }) {
  const countdown = useCountdown(position.settlementDate)
  const payout = btcPrice > 0 ? projectedPayout(position, btcPrice) : null

  const isSellHigh = position.type === 'sell_high'
  const isExercised = payout?.status === 'exercised'
  const pctFromStrike = btcPrice > 0
    ? ((btcPrice - position.strikePrice) / position.strikePrice * 100)
    : 0

  const progress = (() => {
    const total = new Date(position.settlementDate) - new Date(position.createdAt)
    const elapsed = Date.now() - new Date(position.createdAt)
    return Math.min(Math.max(elapsed / total * 100, 0), 100)
  })()

  return (
    <tr className="border-b border-app-border hover:bg-app-hover/50 transition-colors">
      {/* Type */}
      <td className="px-4 py-3">
        <div className={`text-xs font-semibold ${isSellHigh ? 'text-app-red' : 'text-app-green'}`}>
          {isSellHigh ? '↑ Sell High' : '↓ Buy Low'}
        </div>
        <div className="text-[10px] text-app-muted">{position.asset}</div>
      </td>

      {/* Amount */}
      <td className="px-4 py-3">
        <div className="text-xs font-mono text-app-text">
          {isSellHigh
            ? `${position.amount.toFixed(6)} BTC`
            : `$${position.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
        </div>
        {btcPrice > 0 && (
          <div className="text-[10px] text-app-muted font-mono">
            ≈ ${(isSellHigh ? position.amount * btcPrice : position.amount).toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </div>
        )}
      </td>

      {/* Strike */}
      <td className="px-4 py-3">
        <div className="text-xs font-mono text-app-text">${position.strikePrice.toLocaleString()}</div>
        <div className={`text-[10px] font-mono ${pctFromStrike >= 0 ? 'text-app-green' : 'text-app-red'}`}>
          {pctFromStrike > 0 ? '+' : ''}{pctFromStrike.toFixed(2)}%
        </div>
      </td>

      {/* APR */}
      <td className="px-4 py-3">
        <div className="text-xs font-semibold text-app-accent">{position.apr.toFixed(2)}%</div>
        <div className="text-[10px] text-app-muted">{position.tenor}D tenor</div>
      </td>

      {/* Time remaining */}
      <td className="px-4 py-3">
        <div className="text-xs font-mono text-app-text">{countdown}</div>
        <div className="mt-1 h-1 bg-app-border rounded-full overflow-hidden w-20">
          <div
            className="h-full bg-app-accent rounded-full transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </td>

      {/* Projected payout */}
      <td className="px-4 py-3">
        {payout ? (
          <div>
            <div className={`text-xs font-mono font-semibold ${isExercised ? 'text-app-green' : 'text-app-accent'}`}>
              {payout.asset === 'USDT'
                ? `$${payout.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : `${payout.amount.toFixed(6)} BTC`}
            </div>
            <div className={`text-[10px] ${isExercised ? 'text-app-green' : 'text-app-muted'}`}>
              {isExercised ? '● Exercised' : '○ Expires unexercised'}
            </div>
          </div>
        ) : <span className="text-app-muted text-xs">—</span>}
      </td>

      {/* Status */}
      <td className="px-4 py-3">
        <span className="badge-accent">Active</span>
      </td>
    </tr>
  )
}

export default function ActivePositions() {
  const { positions, prices } = useApp()
  const active = positions.filter(p => p.status === 'active')

  if (active.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="w-12 h-12 bg-app-card rounded-xl border border-app-border flex items-center justify-center mb-4">
          <svg viewBox="0 0 24 24" fill="none" stroke="#8A9BB0" strokeWidth="1.5" className="w-6 h-6">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="3" y1="9" x2="21" y2="9" />
            <line x1="9" y1="21" x2="9" y2="9" />
          </svg>
        </div>
        <div className="text-sm text-app-muted">No active positions</div>
        <div className="text-xs text-app-muted mt-1">Subscribe to a product to get started</div>
      </div>
    )
  }

  return (
    <div className="overflow-auto">
      <table className="w-full min-w-[720px]">
        <thead>
          <tr className="border-b border-app-border">
            {['Type', 'Amount', 'Target Price', 'APR', 'Time Left', 'Projected Payout', 'Status'].map(h => (
              <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {active.map(pos => (
            <PositionRow key={pos.id} position={pos} btcPrice={prices.BTC} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
