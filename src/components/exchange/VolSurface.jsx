import React, { useMemo } from 'react'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts'
import { useApp } from '../../context/AppContext'

const EXPIRY_COLORS = ['#3772FF', '#00C087', '#3772FF']
const MAX_EXPIRIES = 3

function formatExpiry(ts) {
  const now = Date.now()
  const days = Math.round((ts - now) / (24 * 3600 * 1000))
  const date = new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  if (days <= 7)  return { short: `${days}D`,  full: `${days}D (${date})` }
  if (days <= 14) return { short: `~2W`,        full: `~2W (${date})` }
  if (days <= 35) return { short: `~1M`,        full: `~1M (${date})` }
  return { short: date, full: date }
}

// Build vol surface data: [{moneyness, label, expiry1: iv, expiry2: iv, expiry3: iv}]
function buildVolSurface(instruments, tickers, spot) {
  if (!spot || !instruments?.BTC?.length) return { points: [], expiries: [] }

  const now = Date.now()
  const btcInsts = instruments.BTC

  // Find nearest MAX_EXPIRIES future expiries that have at least some ticker data
  const allExpiries = [...new Set(
    btcInsts
      .filter(i => i.expiration_timestamp > now && i.option_type === 'call')
      .map(i => i.expiration_timestamp)
  )].sort((a, b) => a - b)

  // Only include expiries we have ticker data for
  const expiriesWithData = allExpiries.filter(expiryTs => {
    const expiryInsts = btcInsts.filter(
      i => i.expiration_timestamp === expiryTs && i.option_type === 'call'
    )
    return expiryInsts.some(inst => tickers[inst.instrument_name]?.mark_iv != null)
  }).slice(0, MAX_EXPIRIES)

  if (!expiriesWithData.length) return { points: [], expiries: [] }

  const expLabels = expiriesWithData.map(ts => {
    const fmt = formatExpiry(ts)
    return { ts, short: fmt.short, full: fmt.full }
  })

  // Build a map keyed by moneyness bucket (nearest 5%)
  const moneynessMap = {}

  for (const expInfo of expLabels) {
    const expInsts = btcInsts.filter(
      i => i.expiration_timestamp === expInfo.ts && i.option_type === 'call'
    )
    for (const inst of expInsts) {
      const ticker = tickers[inst.instrument_name]
      if (!ticker?.mark_iv) continue

      // Moneyness as % of spot, rounded to nearest integer
      const moneyness = Math.round((inst.strike / spot) * 100)

      // Filter to reasonable range (75%–130%)
      if (moneyness < 75 || moneyness > 130) continue

      const key = moneyness
      if (!moneynessMap[key]) {
        moneynessMap[key] = {
          moneyness,
          strike: inst.strike,
          label: `${moneyness}%`,
        }
      }
      moneynessMap[key][expInfo.short] = parseFloat(ticker.mark_iv.toFixed(1))
      moneynessMap[key][`${expInfo.short}_bidask`] =
        ticker.bid_iv != null && ticker.ask_iv != null
          ? `${ticker.bid_iv.toFixed(1)} / ${ticker.ask_iv.toFixed(1)}`
          : null
    }
  }

  const points = Object.values(moneynessMap)
    .filter(p => expLabels.some(e => p[e.short] != null))
    .sort((a, b) => a.moneyness - b.moneyness)

  return { points, expiries: expLabels }
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-app-card border border-app-border rounded-lg px-3 py-2 shadow-xl text-xs">
      <div className="text-app-text font-semibold mb-1">{label} of spot</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ color: p.color }} className="font-mono flex justify-between gap-4">
          <span>{p.name}</span>
          <span>{p.value?.toFixed(1)}%</span>
        </div>
      ))}
    </div>
  )
}

function SkewStats({ points, expiries }) {
  if (!points.length || !expiries.length) return null
  const exp = expiries[0].short

  const atmIdx = points.reduce((best, p, i) =>
    Math.abs(p.moneyness - 100) < Math.abs(points[best].moneyness - 100) ? i : best
  , 0)

  const atm = points[atmIdx]?.[exp]
  const otmCall = points.find(p => p.moneyness >= 110)?.[exp]
  const otmPut = points.find(p => p.moneyness <= 90)?.[exp]

  if (atm == null) return null

  const skew = otmPut != null && otmCall != null ? otmPut - otmCall : null
  const putCallSkew = skew != null
    ? skew > 2 ? 'Put Skew (fear)' : skew < -2 ? 'Call Skew (greed)' : 'Balanced'
    : null

  return (
    <div className="grid grid-cols-4 gap-3">
      <div className="card text-center">
        <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">ATM IV</div>
        <div className="text-xl font-bold font-mono text-app-accent">{atm.toFixed(1)}%</div>
        <div className="text-[10px] text-app-muted">{expiries[0].full}</div>
      </div>
      {otmPut != null && (
        <div className="card text-center">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">90% Put IV</div>
          <div className="text-xl font-bold font-mono text-app-red">{otmPut.toFixed(1)}%</div>
          <div className="text-[10px] text-app-muted">OTM put demand</div>
        </div>
      )}
      {otmCall != null && (
        <div className="card text-center">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">110% Call IV</div>
          <div className="text-xl font-bold font-mono text-app-green">{otmCall.toFixed(1)}%</div>
          <div className="text-[10px] text-app-muted">OTM call demand</div>
        </div>
      )}
      {skew != null && (
        <div className="card text-center">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">25δ Skew</div>
          <div className={`text-xl font-bold font-mono ${skew > 2 ? 'text-app-red' : skew < -2 ? 'text-app-green' : 'text-app-text'}`}>
            {skew > 0 ? '+' : ''}{skew.toFixed(1)}%
          </div>
          <div className="text-[10px] text-app-muted">{putCallSkew}</div>
        </div>
      )}
    </div>
  )
}

export default function VolSurface() {
  const { prices } = useApp()
  const { deribitOptionTickers, deribitInstruments, deribitConnected, BTC: spot, btcIV } = prices

  const { points, expiries } = useMemo(
    () => buildVolSurface(deribitInstruments, deribitOptionTickers, spot),
    [deribitInstruments, deribitOptionTickers, spot]
  )

  const hasData = points.length >= 3

  if (!deribitConnected) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <div className="w-8 h-8 border-2 border-app-red border-t-transparent rounded-full animate-spin" />
        <div className="text-sm text-app-muted">Connecting to Deribit…</div>
        <div className="text-xs text-app-muted">Vol Surface requires live Deribit market data</div>
      </div>
    )
  }

  if (!hasData) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <div className="w-8 h-8 border-2 border-app-accent border-t-transparent rounded-full animate-spin" />
        <div className="text-sm text-app-muted">Fetching options chain from Deribit…</div>
        <div className="text-xs text-app-muted">
          Subscribing to {expiries.length} expiry{expiries.length !== 1 ? 'ies' : ''} × 7 strikes
        </div>
        {expiries.length > 0 && (
          <div className="text-[10px] text-app-muted">
            Expiries: {expiries.map(e => e.full).join(' · ')}
          </div>
        )}
      </div>
    )
  }

  // ATM IV line (constant) for reference
  const atmIV = btcIV * 100

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-app-text">BTC Volatility Surface</h2>
          <p className="text-xs text-app-muted mt-0.5">
            Live IV smile from Deribit options chain · Calls only · Updates every 500ms
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-app-accent animate-pulse" />
          <span className="text-xs text-app-accent font-semibold">DERIBIT LIVE</span>
          <span className="text-[10px] text-app-muted ml-2">
            {expiries.length} expir{expiries.length !== 1 ? 'ies' : 'y'} · {points.length} strike{points.length !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* Quick stats */}
      <SkewStats points={points} expiries={expiries} />

      {/* Vol smile chart */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider">
            Implied Volatility Smile / Skew
          </h3>
          <div className="text-[10px] text-app-muted">
            X-axis: Strike as % of spot (${spot.toLocaleString('en-US', { maximumFractionDigits: 0 })})
          </div>
        </div>

        <div style={{ height: 300 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: '#8A9BB0' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tickFormatter={v => `${v.toFixed(0)}%`}
                tick={{ fontSize: 9, fill: '#8A9BB0' }}
                tickLine={false}
                axisLine={false}
                width={38}
                domain={['auto', 'auto']}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend
                formatter={v => <span style={{ color: '#8A9BB0', fontSize: 10 }}>{v}</span>}
              />

              {/* ATM reference line */}
              <ReferenceLine
                x="100%"
                stroke="#8A9BB0"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
                label={{ value: 'ATM', fill: '#8A9BB0', fontSize: 9, position: 'top' }}
              />

              {expiries.map((exp, i) => (
                <Line
                  key={exp.short}
                  name={exp.full}
                  type="monotone"
                  dataKey={exp.short}
                  stroke={EXPIRY_COLORS[i]}
                  strokeWidth={i === 0 ? 2.5 : 1.5}
                  strokeDasharray={i === 0 ? undefined : i === 1 ? '6 2' : '3 3'}
                  dot={{ r: 3, fill: EXPIRY_COLORS[i], stroke: EXPIRY_COLORS[i] }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="text-[10px] text-app-muted mt-2">
          Each point is Deribit <code className="bg-app-border px-1 rounded">mark_iv</code> for the nearest BTC call at that moneyness bucket.
          Skew = put IV &gt; call IV at same delta → fear premium.
        </div>
      </div>

      {/* Raw data table */}
      <div className="card">
        <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">
          Strike-by-Strike IV Table
          <span className="ml-2 text-[9px] normal-case font-normal">(bid iv / ask iv in parentheses)</span>
        </h3>
        <div className="overflow-auto">
          <table className="w-full min-w-[500px]">
            <thead>
              <tr className="border-b border-app-border">
                <th className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase">Strike</th>
                <th className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase">Moneyness</th>
                {expiries.map(e => (
                  <th key={e.short} className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase">
                    {e.full}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map(p => {
                const isAtm = p.moneyness >= 98 && p.moneyness <= 102
                return (
                  <tr
                    key={p.moneyness}
                    className={`border-b border-app-border ${isAtm ? 'bg-app-accent/5' : 'hover:bg-app-hover/50'} transition-colors`}
                  >
                    <td className="px-3 py-2 text-xs font-mono text-app-text">
                      ${p.strike.toLocaleString()}
                      {isAtm && <span className="ml-1 text-[9px] text-app-accent">ATM</span>}
                    </td>
                    <td className="px-3 py-2 text-xs font-mono text-app-muted">{p.label}</td>
                    {expiries.map(e => {
                      const iv = p[e.short]
                      const bidask = p[`${e.short}_bidask`]
                      return (
                        <td key={e.short} className="px-3 py-2 text-xs font-mono">
                          {iv != null ? (
                            <>
                              <span className="text-app-accent">{iv.toFixed(1)}%</span>
                              {bidask && (
                                <div className="text-[9px] text-app-muted">{bidask}</div>
                              )}
                            </>
                          ) : (
                            <span className="text-app-muted">—</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
