import React, { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { blackScholes } from '../../utils/blackScholes'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'

const COLORS = ['#3772FF', '#00C087', '#FF4B55', '#5B8FFF', '#7B61FF']

export default function PremiumRevenue() {
  const { positions, history, prices } = useApp()
  const spot = prices.BTC || 1
  const { btcIV, ethIV } = prices

  const stats = useMemo(() => {
    let totalPremiumPaid = 0
    let totalNotionalUSD = 0
    let sellHighCount = 0
    let buyLowCount = 0
    const byType = { sell_high: 0, buy_low: 0 }
    const byTenor = {}
    const ivSpreads = []

    for (const pos of positions) {
      const now = Date.now()
      const daysLeft = Math.max((new Date(pos.settlementDate) - now) / 86400000, 0)
      const sigma = pos.asset === 'ETH' ? ethIV : btcIV
      // Premium = notional USDT × APR × (daysLeft/365)
      const notionalUSDT = pos.type === 'sell_high' ? pos.amount * spot : pos.amount
      const premiumUSD = notionalUSDT * (pos.apr / 100) * (daysLeft / 365)

      totalPremiumPaid += premiumUSD
      totalNotionalUSD += notionalUSDT

      if (pos.type === 'sell_high') sellHighCount++
      else buyLowCount++

      byType[pos.type] += premiumUSD

      const tk = `${pos.tenor}D`
      byTenor[tk] = (byTenor[tk] || 0) + premiumUSD

      // IV spread revenue: exchange marks up IV by ~3%
      const marketIV = sigma - 0.03
      const T = daysLeft / 365
      const spreadPnL = (sigma - marketIV) * notionalUSDT * Math.sqrt(T) * 0.4
      ivSpreads.push(spreadPnL)
    }

    // Historical settled revenue
    const settledRevenue = history.reduce((s, h) => {
      const interestFactor = h.apr / 100 * h.tenor / 365
      return s + (h.type === 'sell_high'
        ? h.amount * interestFactor * (h.settledPrice || spot)
        : h.amount * interestFactor)
    }, 0)

    const ivSpreadRevenue = ivSpreads.reduce((s, v) => s + v, 0)

    return {
      totalPremiumPaid,
      totalNotionalUSD,
      sellHighCount,
      buyLowCount,
      byType,
      byTenorData: Object.entries(byTenor).map(([k, v]) => ({ tenor: k, premium: parseFloat(v.toFixed(2)) })),
      settledRevenue,
      ivSpreadRevenue,
      avgAPR: positions.length > 0
        ? positions.reduce((s, p) => s + p.apr, 0) / positions.length
        : 0,
    }
  }, [positions, history, spot, btcIV, ethIV])

  const pieData = [
    { name: 'Sell High (Calls)', value: parseFloat(stats.byType.sell_high.toFixed(2)) },
    { name: 'Buy Low (Puts)', value: parseFloat(stats.byType.buy_low.toFixed(2)) },
  ].filter(d => d.value > 0)

  return (
    <div className="space-y-5">
      {/* Summary metrics */}
      <div className="grid grid-cols-4 gap-3">
        {[
          {
            label: 'Total Premium Outstanding',
            value: `$${stats.totalPremiumPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
            sub: 'Premium owed to users (options value)',
            color: 'text-app-red',
          },
          {
            label: 'Total Notional USD',
            value: `$${stats.totalNotionalUSD.toLocaleString('en-US', { maximumFractionDigits: 0 })}`,
            sub: 'Total BTC equivalent value at risk',
            color: 'text-app-text',
          },
          {
            label: 'Avg APR Offered',
            value: `${stats.avgAPR.toFixed(2)}%`,
            sub: 'Weighted avg APR across active positions',
            color: 'text-app-accent',
          },
          {
            label: 'Settled Revenue',
            value: `$${stats.settledRevenue.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
            sub: 'Interest earned from expired positions',
            color: 'text-app-green',
          },
        ].map(s => (
          <div key={s.label} className="card">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">{s.label}</div>
            <div className={`text-xl font-bold font-mono ${s.color}`}>{s.value}</div>
            <div className="text-[10px] text-app-muted mt-1">{s.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* Premium by tenor */}
        {stats.byTenorData.length > 0 && (
          <div className="card">
            <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">Premium by Tenor</h3>
            <div style={{ height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byTenorData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
                  <XAxis dataKey="tenor" tick={{ fontSize: 10, fill: '#8A9BB0' }} tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={v => `$${v}`} tick={{ fontSize: 10, fill: '#8A9BB0' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{ background: '#161B27', border: '1px solid #222A3D', borderRadius: 8, fontSize: 11 }}
                    formatter={(v) => [`$${v.toFixed(2)}`, 'Premium']}
                  />
                  <Bar dataKey="premium" fill="#3772FF" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Premium split pie */}
        {pieData.length > 0 && (
          <div className="card">
            <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">Premium by Product Type</h3>
            <div style={{ height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    dataKey="value"
                    paddingAngle={3}
                  >
                    {pieData.map((entry, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: '#161B27', border: '1px solid #222A3D', borderRadius: 8, fontSize: 11 }}
                    formatter={(v) => [`$${v.toFixed(2)}`, 'Premium']}
                  />
                  <Legend
                    formatter={(v) => <span style={{ color: '#8A9BB0', fontSize: 11 }}>{v}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* IV details table */}
      <div className="card">
        <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">Implied Volatility & Pricing</h3>
        <div className="overflow-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-app-border">
                {['Position', 'Type', 'Tenor', 'IV Used', 'Market IV (est.)', 'IV Spread', 'Premium', 'APR'].map(h => (
                  <th key={h} className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {positions.map(pos => {
                const sigma = pos.asset === 'ETH' ? ethIV : btcIV
                const marketIV = sigma - 0.03
                const spread = (sigma - marketIV) * 100
                const now = Date.now()
                const daysLeft = Math.max((new Date(pos.settlementDate) - now) / 86400000, 0)
                const notionalUSDT = pos.type === 'sell_high' ? pos.amount * spot : pos.amount
                const premiumUSD = notionalUSDT * (pos.apr / 100) * (daysLeft / 365)

                return (
                  <tr key={pos.id} className="border-b border-app-border hover:bg-app-hover/50">
                    <td className="px-3 py-2 text-[10px] font-mono text-app-text">
                      {pos.asset}-{pos.strikePrice.toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`badge ${pos.type === 'sell_high' ? 'badge-red' : 'badge-green'}`}>
                        {pos.type === 'sell_high' ? 'CALL' : 'PUT'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs text-app-muted">{pos.tenor}D</td>
                    <td className="px-3 py-2 text-xs font-mono text-app-accent">{(sigma * 100).toFixed(1)}%</td>
                    <td className="px-3 py-2 text-xs font-mono text-app-muted">{(marketIV * 100).toFixed(1)}%</td>
                    <td className="px-3 py-2 text-xs font-mono text-app-green">+{spread.toFixed(1)}%</td>
                    <td className="px-3 py-2 text-xs font-mono text-app-text">${premiumUSD.toFixed(2)}</td>
                    <td className="px-3 py-2 text-xs font-semibold text-app-accent">{pos.apr.toFixed(2)}%</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {positions.length === 0 && (
            <div className="text-center py-6 text-xs text-app-muted">No active positions</div>
          )}
        </div>
      </div>
    </div>
  )
}
