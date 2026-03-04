import React, { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { blackScholes } from '../../utils/blackScholes'
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts'

function computeAggregateGreeks(positions, spot, btcIV, ethIV) {
  let delta = 0, gamma = 0, theta = 0, vega = 0
  const byExpiry = {}

  for (const pos of positions) {
    const now = Date.now()
    const expiry = new Date(pos.settlementDate).getTime()
    const T = Math.max((expiry - now) / (365 * 24 * 3600 * 1000), 0.0001)
    const type = pos.type === 'sell_high' ? 'call' : 'put'
    const sigma = pos.asset === 'ETH' ? ethIV : btcIV
    const g = blackScholes(spot, pos.strikePrice, T, 0.03, sigma, type)
    const notional = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice

    // Exchange SHORT: flip signs
    delta += -g.delta * notional
    gamma += -g.gamma * notional
    theta += -g.theta * notional
    vega += -g.vega * notional

    const expiryKey = new Date(pos.settlementDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    if (!byExpiry[expiryKey]) byExpiry[expiryKey] = { expiry: expiryKey, delta: 0, gamma: 0, theta: 0, vega: 0 }
    byExpiry[expiryKey].delta += -g.delta * notional
    byExpiry[expiryKey].gamma += -g.gamma * notional
    byExpiry[expiryKey].theta += -g.theta * notional
    byExpiry[expiryKey].vega += -g.vega * notional
  }

  return { delta, gamma, theta, vega, byExpiry: Object.values(byExpiry) }
}

function GreekCard({ label, value, unit, risk, description }) {
  const color =
    risk === 'high' ? 'border-app-red/50 bg-app-red/5' :
    risk === 'medium' ? 'border-app-accent/50 bg-app-accent/5' :
    'border-app-green/50 bg-app-green/5'
  const textColor =
    risk === 'high' ? 'text-app-red' :
    risk === 'medium' ? 'text-app-accent' :
    'text-app-green'

  return (
    <div className={`border rounded-xl p-4 ${color}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-app-muted font-semibold uppercase tracking-wider">{label}</span>
        <span className={`badge text-[10px] ${risk === 'high' ? 'badge-red' : risk === 'medium' ? 'badge-accent' : 'badge-green'}`}>
          {risk === 'high' ? 'High Risk' : risk === 'medium' ? 'Moderate' : 'Low Risk'}
        </span>
      </div>
      <div className={`text-2xl font-bold font-mono ${textColor}`}>
        {typeof value === 'number' ? (
          Math.abs(value) < 0.001
            ? value.toExponential(3)
            : value.toFixed(Math.abs(value) < 0.1 ? 4 : 2)
        ) : value}
        <span className="text-sm ml-1 font-normal text-app-muted">{unit}</span>
      </div>
      <div className="text-[10px] text-app-muted mt-1">{description}</div>
    </div>
  )
}

function assessRisk(greek, value) {
  switch (greek) {
    case 'delta': return Math.abs(value) > 2 ? 'high' : Math.abs(value) > 0.5 ? 'medium' : 'low'
    case 'gamma': return Math.abs(value) > 0.01 ? 'high' : Math.abs(value) > 0.003 ? 'medium' : 'low'
    case 'theta': return Math.abs(value) > 100 ? 'high' : Math.abs(value) > 30 ? 'medium' : 'low'
    case 'vega': return Math.abs(value) > 500 ? 'high' : Math.abs(value) > 100 ? 'medium' : 'low'
    default: return 'low'
  }
}

export default function GreeksPanel() {
  const { positions, prices } = useApp()
  const spot = prices.BTC || 1
  const { btcIV, ethIV } = prices

  const { delta, gamma, theta, vega, byExpiry } = useMemo(
    () => computeAggregateGreeks(positions, spot, btcIV, ethIV),
    [positions, spot, btcIV, ethIV]
  )

  if (positions.length === 0) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="text-sm text-app-muted">No positions to compute Greeks</div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Aggregate Greeks cards */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-3">Portfolio Greeks (Aggregate)</h2>
        <div className="grid grid-cols-4 gap-3">
          <GreekCard
            label="Delta (Δ)"
            value={delta}
            unit="BTC"
            risk={assessRisk('delta', delta)}
            description="Price sensitivity — how much PnL changes per $1 move in BTC"
          />
          <GreekCard
            label="Gamma (Γ)"
            value={gamma}
            unit="BTC/$"
            risk={assessRisk('gamma', gamma)}
            description="Rate of delta change — acceleration risk"
          />
          <GreekCard
            label="Theta (Θ)"
            value={theta}
            unit="$/day"
            risk={assessRisk('theta', theta)}
            description="Time decay — daily P&L from time passing (positive = earn)"
          />
          <GreekCard
            label="Vega (V)"
            value={vega}
            unit="$/1%IV"
            risk={assessRisk('vega', vega)}
            description="Volatility sensitivity — P&L per 1% change in implied vol"
          />
        </div>
      </div>

      {/* Greeks by expiry bar chart */}
      {byExpiry.length > 0 && (
        <div className="card">
          <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">Delta Exposure by Expiry</h3>
          <div style={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byExpiry} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
                <XAxis dataKey="expiry" tick={{ fontSize: 10, fill: '#8A9BB0' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#8A9BB0' }} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{ background: '#161B27', border: '1px solid #222A3D', borderRadius: 8, fontSize: 11 }}
                  formatter={(v) => [v.toFixed(4), 'Delta']}
                />
                <Bar dataKey="delta" fill="#3772FF" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Interpretation */}
      <div className="card">
        <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">Interpretation</h3>
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="flex gap-2">
              <div className={`w-2 h-2 rounded-full mt-1 flex-shrink-0 ${delta < 0 ? 'bg-app-green' : 'bg-app-red'}`} />
              <div>
                <span className="text-app-text font-semibold">Delta {delta.toFixed(4)} BTC </span>
                <span className="text-app-muted">
                  {delta < 0
                    ? '— Exchange is net short delta. Profits if BTC falls.'
                    : '— Exchange is net long delta. Profits if BTC rises.'}
                </span>
              </div>
            </div>
            <div className="flex gap-2">
              <div className={`w-2 h-2 rounded-full mt-1 flex-shrink-0 ${theta > 0 ? 'bg-app-green' : 'bg-app-red'}`} />
              <div>
                <span className="text-app-text font-semibold">Theta {theta.toFixed(2)} $/day </span>
                <span className="text-app-muted">
                  {theta > 0
                    ? '— Positive theta: time decay earns the exchange money daily.'
                    : '— Negative theta: time decay costs the exchange money daily.'}
                </span>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex gap-2">
              <div className={`w-2 h-2 rounded-full mt-1 flex-shrink-0 ${gamma < 0 ? 'bg-app-red' : 'bg-app-green'}`} />
              <div>
                <span className="text-app-text font-semibold">Gamma {gamma.toFixed(6)} </span>
                <span className="text-app-muted">
                  {gamma < 0
                    ? '— Negative gamma: large BTC moves hurt the exchange.'
                    : '— Positive gamma: large BTC moves benefit the exchange.'}
                </span>
              </div>
            </div>
            <div className="flex gap-2">
              <div className={`w-2 h-2 rounded-full mt-1 flex-shrink-0 ${vega < 0 ? 'bg-app-green' : 'bg-app-red'}`} />
              <div>
                <span className="text-app-text font-semibold">Vega {vega.toFixed(2)} </span>
                <span className="text-app-muted">
                  {vega < 0
                    ? '— Short vega: exchange profits when IV decreases.'
                    : '— Long vega: exchange profits when IV increases.'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
