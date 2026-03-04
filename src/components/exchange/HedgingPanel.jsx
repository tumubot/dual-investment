import React, { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { blackScholes } from '../../utils/blackScholes'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'

function computeDelta(positions, spot, btcIV, ethIV) {
  return positions.reduce((sum, pos) => {
    const now = Date.now()
    const T = Math.max((new Date(pos.settlementDate) - now) / (365 * 24 * 3600 * 1000), 0.0001)
    const type = pos.type === 'sell_high' ? 'call' : 'put'
    const sigma = pos.asset === 'ETH' ? ethIV : btcIV
    const g = blackScholes(spot, pos.strikePrice, T, 0.03, sigma, type)
    const notional = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
    return sum + (-g.delta * notional)
  }, 0)
}

function buildPnLProfile(positions, spot, btcIV, ethIV) {
  if (!spot || positions.length === 0) return []
  const range = 0.25 // ±25%
  const steps = 40
  const points = []

  for (let i = 0; i <= steps; i++) {
    const priceMult = (1 - range) + (2 * range * i / steps)
    const S = spot * priceMult

    let pnl = 0
    for (const pos of positions) {
      const now = Date.now()
      const T = Math.max((new Date(pos.settlementDate) - now) / (365 * 24 * 3600 * 1000), 0.0001)
      const type = pos.type === 'sell_high' ? 'call' : 'put'
      const sigma = pos.asset === 'ETH' ? ethIV : btcIV
      const initG = blackScholes(spot, pos.strikePrice, T, 0.03, sigma, type)
      const newG = blackScholes(S, pos.strikePrice, T, 0.03, sigma, type)
      const notional = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
      // Exchange is short: lost premium if option more expensive, gained if cheaper
      pnl += -(newG.price - initG.price) * notional
    }

    points.push({ price: Math.round(S), pnl: parseFloat(pnl.toFixed(2)) })
  }
  return points
}

export default function HedgingPanel() {
  const { positions, prices } = useApp()
  const spot = prices.BTC || 1

  const { btcIV, ethIV } = prices
  const portfolioDelta = useMemo(() => computeDelta(positions, spot, btcIV, ethIV), [positions, spot, btcIV, ethIV])
  const pnlProfile = useMemo(() => buildPnLProfile(positions, spot, btcIV, ethIV), [positions, spot, btcIV, ethIV])

  const hedgeQty = -portfolioDelta  // BTC futures to buy/short
  const hedgeUSD = hedgeQty * spot
  const isNeutral = Math.abs(portfolioDelta) < 0.001

  if (positions.length === 0) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="text-sm text-app-muted">No positions to hedge</div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Hedge summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Portfolio Delta</div>
          <div className={`text-2xl font-bold font-mono ${portfolioDelta < 0 ? 'text-app-red' : 'text-app-green'}`}>
            {portfolioDelta.toFixed(4)}
          </div>
          <div className="text-xs text-app-muted mt-1">BTC equivalent exposure</div>
        </div>

        <div className="card">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Required Hedge</div>
          <div className={`text-2xl font-bold font-mono ${hedgeQty > 0 ? 'text-app-green' : 'text-app-red'}`}>
            {hedgeQty > 0 ? '+' : ''}{hedgeQty.toFixed(4)} BTC
          </div>
          <div className="text-xs text-app-muted mt-1">
            {hedgeQty > 0 ? 'Buy (long) futures' : 'Sell (short) futures'} to neutralize
          </div>
        </div>

        <div className="card">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Hedge Notional</div>
          <div className={`text-2xl font-bold font-mono ${hedgeUSD > 0 ? 'text-app-green' : 'text-app-red'}`}>
            ${Math.abs(hedgeUSD).toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </div>
          <div className="text-xs text-app-muted mt-1">USD notional of futures trade</div>
        </div>
      </div>

      {/* Hedge instruction */}
      <div className={`border rounded-xl p-4 ${isNeutral ? 'border-app-green/40 bg-app-green/5' : 'border-app-accent/40 bg-app-accent/5'}`}>
        <div className="flex items-center gap-2 mb-2">
          <div className={`w-2.5 h-2.5 rounded-full ${isNeutral ? 'bg-app-green' : 'bg-app-accent'} ${!isNeutral ? 'animate-pulse' : ''}`} />
          <span className="text-sm font-semibold text-app-text">
            {isNeutral ? 'Delta Neutral ✓' : 'Hedge Required'}
          </span>
        </div>
        {isNeutral ? (
          <div className="text-xs text-app-muted">Portfolio is approximately delta neutral. No immediate hedging action needed.</div>
        ) : (
          <div className="text-xs text-app-muted space-y-1">
            <div>
              To achieve delta neutrality:
              <span className={`ml-1 font-semibold ${hedgeQty > 0 ? 'text-app-green' : 'text-app-red'}`}>
                {hedgeQty > 0 ? `BUY ${hedgeQty.toFixed(4)} BTC` : `SELL ${Math.abs(hedgeQty).toFixed(4)} BTC`}
              </span>
              {' '}perpetual futures at ~${spot.toLocaleString('en-US', { maximumFractionDigits: 0 })}
            </div>
            <div className="text-[10px] text-app-muted">
              This is a simulated hedge. In production, execute via futures market.
            </div>
          </div>
        )}
      </div>

      {/* P&L Profile chart */}
      {pnlProfile.length > 0 && (
        <div className="card">
          <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">
            Options P&L Profile (vs BTC Price)
          </h3>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={pnlProfile} margin={{ top: 4, right: 4, bottom: 0, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
                <XAxis
                  dataKey="price"
                  tickFormatter={v => `$${(v / 1000).toFixed(0)}k`}
                  tick={{ fontSize: 9, fill: '#8A9BB0' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tickFormatter={v => v >= 0 ? `+$${v.toLocaleString()}` : `-$${Math.abs(v).toLocaleString()}`}
                  tick={{ fontSize: 9, fill: '#8A9BB0' }}
                  tickLine={false}
                  axisLine={false}
                  width={70}
                />
                <Tooltip
                  contentStyle={{ background: '#161B27', border: '1px solid #222A3D', borderRadius: 8, fontSize: 11 }}
                  formatter={(v) => [`${v >= 0 ? '+' : ''}$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`, 'Exchange PnL']}
                  labelFormatter={v => `BTC = $${v.toLocaleString()}`}
                />
                <ReferenceLine y={0} stroke="#222A3D" strokeWidth={1} />
                <ReferenceLine x={spot} stroke="#3772FF" strokeDasharray="4 4" strokeWidth={1} label={{ value: 'Spot', fill: '#3772FF', fontSize: 10, position: 'top' }} />
                <Line
                  type="monotone"
                  dataKey="pnl"
                  stroke="#3772FF"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[10px] text-app-muted mt-2">
            Shows exchange PnL as BTC price varies ±25% from current spot. Negative = loss for exchange.
          </div>
        </div>
      )}

      {/* Position-level deltas */}
      <div className="card">
        <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">Per-Position Delta</h3>
        <div className="space-y-2">
          {positions.map(pos => {
            const now = Date.now()
            const T = Math.max((new Date(pos.settlementDate) - now) / (365 * 24 * 3600 * 1000), 0.0001)
            const type = pos.type === 'sell_high' ? 'call' : 'put'
            const sigma = pos.asset === 'ETH' ? ethIV : btcIV
            const g = blackScholes(spot, pos.strikePrice, T, 0.03, sigma, type)
            const notional = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
            const posD = -g.delta * notional
            const pct = Math.abs(posD) / (Math.abs(portfolioDelta) || 1) * 100

            return (
              <div key={pos.id} className="flex items-center gap-3">
                <div className="w-32 text-[10px] text-app-muted font-mono truncate">
                  {pos.asset}-{pos.strikePrice.toLocaleString()}
                </div>
                <div className="flex-1 h-1.5 bg-app-border rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${posD < 0 ? 'bg-app-red' : 'bg-app-green'}`}
                    style={{ width: `${Math.min(pct, 100)}%` }}
                  />
                </div>
                <div className={`text-xs font-mono w-20 text-right ${posD < 0 ? 'text-app-red' : 'text-app-green'}`}>
                  {posD.toFixed(4)}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
