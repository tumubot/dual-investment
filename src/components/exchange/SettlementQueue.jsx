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

function QueueRow({ position, btcPrice }) {
  const countdown = useCountdown(position.settlementDate)
  const payout = btcPrice > 0 ? projectedPayout(position, btcPrice) : null
  const isSellHigh = position.type === 'sell_high'
  const timeMs = new Date(position.settlementDate).getTime() - Date.now()
  const urgency = timeMs < 3600000 ? 'high' : timeMs < 86400000 ? 'medium' : 'low'

  const notionalUSD = isSellHigh ? position.amount * btcPrice : position.amount

  return (
    <tr className="border-b border-app-border hover:bg-app-hover/50 transition-colors">
      <td className="px-4 py-3">
        <div className={`flex items-center gap-1.5 text-xs font-semibold ${isSellHigh ? 'text-app-red' : 'text-app-green'}`}>
          <div className={`w-1.5 h-1.5 rounded-full ${
            urgency === 'high' ? 'bg-app-red animate-pulse' :
            urgency === 'medium' ? 'bg-app-accent animate-pulse' :
            'bg-app-green'
          }`} />
          {isSellHigh ? 'Sell High' : 'Buy Low'}
        </div>
        <div className="text-[10px] text-app-muted font-mono">{position.asset}</div>
      </td>
      <td className="px-4 py-3">
        <div className="text-xs font-mono text-app-text">${position.strikePrice.toLocaleString()}</div>
        {btcPrice > 0 && (
          <div className={`text-[10px] font-mono ${btcPrice >= position.strikePrice ? 'text-app-green' : 'text-app-red'}`}>
            {btcPrice >= position.strikePrice ? 'Above' : 'Below'} strike
          </div>
        )}
      </td>
      <td className="px-4 py-3 text-xs font-mono text-app-text">
        ${notionalUSD.toLocaleString('en-US', { maximumFractionDigits: 0 })}
      </td>
      <td className="px-4 py-3">
        <div className={`text-xs font-mono font-semibold ${
          urgency === 'high' ? 'text-app-red' :
          urgency === 'medium' ? 'text-app-accent' :
          'text-app-green'
        }`}>
          {countdown}
        </div>
        <div className="text-[10px] text-app-muted">
          {new Date(position.settlementDate).toLocaleString('en-US', {
            month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
          })}
        </div>
      </td>
      <td className="px-4 py-3">
        {payout ? (
          <div>
            <div className={`text-xs font-mono font-semibold ${payout.status === 'exercised' ? 'text-app-red' : 'text-app-green'}`}>
              {payout.asset === 'USDT'
                ? `$${payout.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                : `${payout.amount.toFixed(6)} BTC`}
            </div>
            <div className={`text-[10px] ${payout.status === 'exercised' ? 'text-app-red' : 'text-app-green'}`}>
              → {payout.status === 'exercised' ? 'Exercised' : 'Expires'}
            </div>
          </div>
        ) : <span className="text-app-muted text-xs">—</span>}
      </td>
      <td className="px-4 py-3">
        <span className={`badge ${
          urgency === 'high' ? 'badge-red' :
          urgency === 'medium' ? 'badge-accent' :
          'badge-muted'
        }`}>
          {urgency === 'high' ? 'Imminent' : urgency === 'medium' ? 'Today' : 'Upcoming'}
        </span>
      </td>
    </tr>
  )
}

export default function SettlementQueue() {
  const { positions, prices } = useApp()
  const spot = prices.BTC || 0

  const sorted = [...positions]
    .filter(p => p.status === 'active')
    .sort((a, b) => new Date(a.settlementDate) - new Date(b.settlementDate))

  // Group by urgency
  const imminent = sorted.filter(p => new Date(p.settlementDate) - Date.now() < 3600000)
  const today = sorted.filter(p => {
    const diff = new Date(p.settlementDate) - Date.now()
    return diff >= 3600000 && diff < 86400000
  })
  const upcoming = sorted.filter(p => new Date(p.settlementDate) - Date.now() >= 86400000)

  // Projected exchange cost at current price
  const projectedCost = spot > 0 ? sorted.reduce((sum, pos) => {
    const payout = projectedPayout(pos, spot)
    const usd = payout.asset === 'USDT' ? payout.amount : payout.amount * spot
    const depositUSD = pos.type === 'sell_high' ? pos.amount * spot : pos.amount
    return sum + (usd - depositUSD) // net outflow
  }, 0) : 0

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <div className="text-sm text-app-muted">No pending settlements</div>
        <div className="text-xs text-app-muted mt-1">Active positions will appear here as they approach expiry</div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total Pending', value: sorted.length, sub: 'positions to settle', color: 'text-app-text' },
          { label: 'Imminent (<1h)', value: imminent.length, sub: 'settle within 1 hour', color: imminent.length > 0 ? 'text-app-red' : 'text-app-muted' },
          { label: 'Today (<24h)', value: today.length, sub: 'settle within 24 hours', color: today.length > 0 ? 'text-app-accent' : 'text-app-muted' },
          {
            label: 'Projected Net Cost',
            value: `${projectedCost >= 0 ? '+' : ''}$${projectedCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}`,
            sub: 'at current price (+ = paid to users)',
            color: projectedCost > 0 ? 'text-app-red' : 'text-app-green',
          },
        ].map(s => (
          <div key={s.label} className="card">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">{s.label}</div>
            <div className={`text-xl font-bold font-mono ${s.color}`}>{s.value}</div>
            <div className="text-[10px] text-app-muted mt-0.5">{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Queue table */}
      <div className="overflow-auto">
        <table className="w-full min-w-[700px]">
          <thead>
            <tr className="border-b border-app-border">
              {['Product', 'Strike', 'Notional', 'Time to Expiry', 'Projected Payout', 'Status'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map(pos => (
              <QueueRow key={pos.id} position={pos} btcPrice={spot} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
