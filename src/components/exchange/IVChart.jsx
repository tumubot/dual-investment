import React from 'react'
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
import { calculateAPR } from '../../utils/blackScholes'

const IV_LEVELS = [
  { value: 30,  label: 'Low',      color: '#8A9BB0' },
  { value: 65,  label: 'Normal',   color: '#00C087' },
  { value: 100, label: 'High',     color: '#3772FF' },
  { value: 150, label: 'Extreme',  color: '#FF4B55' },
]

function ivRegime(iv) {
  if (iv > 1.5) return { label: 'Extreme', badge: 'badge-red' }
  if (iv > 1.0) return { label: 'High Vol', badge: 'badge-red' }
  if (iv > 0.6) return { label: 'Elevated', badge: 'badge-accent' }
  if (iv > 0.3) return { label: 'Normal',   badge: 'badge-green' }
  return { label: 'Low Vol', badge: 'badge-green' }
}

function IVStatCard({ label, iv, ready, source, realizedIV }) {
  const color = iv > 1.2 ? 'text-app-red' : iv > 0.8 ? 'text-[#3772FF]' : 'text-app-green'
  const regime = ivRegime(iv)

  return (
    <div className="card flex-1">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-app-muted font-semibold uppercase tracking-wider">{label}</span>
          {ready && (
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
              source === 'deribit'
                ? 'bg-app-accent/20 text-app-accent border border-app-accent/30'
                : 'bg-app-border text-app-muted'
            }`}>
              {source === 'deribit' ? 'DERIBIT' : 'BINANCE'}
            </span>
          )}
        </div>
        {ready && <span className={`badge text-[10px] ${regime.badge}`}>{regime.label}</span>}
      </div>

      {ready ? (
        <>
          <div className={`text-3xl font-bold font-mono ${color}`}>
            {(iv * 100).toFixed(1)}%
          </div>
          <div className="text-xs text-app-muted mt-1">
            {source === 'deribit' ? 'Deribit volatility index' : 'Realized vol (annualized)'}
          </div>
          {source === 'deribit' && realizedIV != null && (
            <div className="text-[10px] text-app-muted mt-1 flex items-center gap-1">
              <span className="text-app-muted">Binance realized:</span>
              <span className="font-mono">{(realizedIV * 100).toFixed(1)}%</span>
              <span className={`ml-1 text-[9px] ${
                iv > realizedIV ? 'text-app-red' : 'text-app-green'
              }`}>
                ({iv > realizedIV ? '+' : ''}{((iv - realizedIV) * 100).toFixed(1)}%)
              </span>
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center gap-2 mt-2">
          <div className="w-4 h-4 border-2 border-app-accent border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-app-muted">Computing from live feed…</span>
        </div>
      )}
    </div>
  )
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-app-card border border-app-border rounded-lg px-3 py-2 shadow-xl text-xs">
      <div className="text-app-muted mb-1">{new Date(label).toLocaleTimeString()}</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ color: p.color }} className="font-mono">
          {p.name}: {p.value?.toFixed(1)}%
        </div>
      ))}
    </div>
  )
}

export default function IVChart() {
  const { prices } = useApp()
  const {
    btcIV, ethIV,
    btcRealizedIV, ethRealizedIV,
    btcDeribitIV, ethDeribitIV,
    btcIVReady, ethIVReady,
    btcIVSource, ethIVSource,
    deribitConnected, binanceConnected,
    ivHistory,
  } = prices

  const displayData = ivHistory.slice(-200)
  const hasData = displayData.length >= 2

  function ivTrend(key) {
    if (displayData.length < 10) return null
    const recent = displayData.slice(-10)
    const first = recent[0][key]
    const last = recent[recent.length - 1][key]
    return last - first
  }
  const btcTrend = ivTrend('btcIV')

  // Determine which lines to show
  const showDeribitLine = deribitConnected && displayData.some(d => d.btcDeribitIV != null)
  const showRealizedLine = displayData.some(d => d.btcRealizedIV != null)

  return (
    <div className="space-y-5">
      {/* Connection status banner */}
      {!deribitConnected && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-app-red/30 bg-app-red/5 text-xs text-app-muted">
          <div className="w-1.5 h-1.5 rounded-full bg-app-red" />
          Deribit disconnected — showing Binance realized volatility as fallback.
          Reconnecting automatically…
        </div>
      )}

      {/* Current IV stats */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-3">Live Implied Volatility</h2>
        <div className="flex gap-4">
          <IVStatCard
            label="BTC IV"
            iv={btcIV}
            ready={btcIVReady}
            source={btcIVSource}
            realizedIV={btcIVSource === 'deribit' ? btcRealizedIV : null}
          />
          <IVStatCard
            label="ETH IV"
            iv={ethIV}
            ready={ethIVReady}
            source={ethIVSource}
            realizedIV={ethIVSource === 'deribit' ? ethRealizedIV : null}
          />

          {/* IV impact on pricing */}
          <div className="card flex-1">
            <div className="text-xs text-app-muted font-semibold uppercase tracking-wider mb-2">
              IV Impact on Pricing
            </div>
            <div className="space-y-2 text-xs">
              {[
                { label: '2% OTM Call (3D)', mult: 1.02, tenor: 3 },
                { label: '5% OTM Call (7D)', mult: 1.05, tenor: 7 },
                { label: '10% OTM Put (14D)', mult: 0.90, tenor: 14 },
              ].map(ex => {
                if (!prices.BTC) return null
                const type = ex.mult > 1 ? 'sell_high' : 'buy_low'
                const strike = prices.BTC * ex.mult
                const apr = calculateAPR(prices.BTC, strike, ex.tenor, type, btcIV, 0.03)
                return (
                  <div key={ex.label} className="flex justify-between">
                    <span className="text-app-muted">{ex.label}</span>
                    <span className="font-mono font-semibold text-app-accent">{apr.toFixed(2)}% APR</span>
                  </div>
                )
              })}
              <div className="text-[9px] text-app-muted pt-1 border-t border-app-border">
                Using {btcIVSource === 'deribit' ? 'Deribit' : 'Binance'} IV: {(btcIV * 100).toFixed(1)}%
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* IV over time chart */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider">
            IV Over Time (Live)
          </h3>
          <div className="flex gap-3 text-[10px] text-app-muted">
            {btcTrend != null && (
              <span className={btcTrend > 0.5 ? 'text-app-red' : btcTrend < -0.5 ? 'text-app-green' : 'text-app-muted'}>
                BTC IV {btcTrend > 0 ? '↑' : '↓'}{Math.abs(btcTrend).toFixed(1)}% (last 10 ticks)
              </span>
            )}
          </div>
        </div>

        {!hasData ? (
          <div className="flex flex-col items-center justify-center h-48">
            <div className="w-6 h-6 border-2 border-app-accent border-t-transparent rounded-full animate-spin mb-3" />
            <div className="text-xs text-app-muted">Accumulating data…</div>
            <div className="text-[10px] text-app-muted mt-1">
              {prices.BTCHistory.length}/20 ticks collected
            </div>
          </div>
        ) : (
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={displayData} margin={{ top: 4, right: 4, bottom: 0, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
                <XAxis
                  dataKey="time"
                  tickFormatter={t => new Date(t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  tick={{ fontSize: 9, fill: '#8A9BB0' }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickFormatter={v => `${v.toFixed(0)}%`}
                  tick={{ fontSize: 9, fill: '#8A9BB0' }}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  domain={['auto', 'auto']}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend formatter={v => <span style={{ color: '#8A9BB0', fontSize: 10 }}>{v}</span>} />

                {IV_LEVELS.map(lvl => (
                  <ReferenceLine
                    key={lvl.value}
                    y={lvl.value}
                    stroke={lvl.color}
                    strokeDasharray="3 3"
                    strokeOpacity={0.4}
                    label={{ value: lvl.label, fill: lvl.color, fontSize: 9, position: 'insideTopRight' }}
                  />
                ))}

                {/* Effective IV (primary) */}
                <Line
                  name={btcIVSource === 'deribit' ? 'BTC IV (Deribit)' : 'BTC IV (Binance)'}
                  type="monotone"
                  dataKey="btcIV"
                  stroke="#3772FF"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />

                {/* Realized IV (secondary, shown when Deribit is active as comparison) */}
                {showRealizedLine && btcIVSource === 'deribit' && (
                  <Line
                    name="BTC Realized (Binance)"
                    type="monotone"
                    dataKey="btcRealizedIV"
                    stroke="#8A9BB0"
                    strokeWidth={1}
                    strokeDasharray="4 3"
                    dot={false}
                    isAnimationActive={false}
                  />
                )}

                {/* ETH IV */}
                <Line
                  name={ethIVSource === 'deribit' ? 'ETH IV (Deribit)' : 'ETH IV (Binance)'}
                  type="monotone"
                  dataKey="ethIV"
                  stroke="#00C087"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="text-[10px] text-app-muted mt-2 flex items-center gap-3">
          <span>
            Source: {btcIVSource === 'deribit'
              ? 'Deribit volatility index — refreshed on every Binance tick'
              : 'Binance realized vol from rolling 100-tick window'}
          </span>
          {btcIVSource === 'deribit' && btcRealizedIV != null && (
            <span>
              Binance realized shown dashed for comparison.
            </span>
          )}
        </div>
      </div>

      {/* IV regime reference */}
      <div className="card">
        <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">IV Regime Reference</h3>
        <div className="grid grid-cols-4 gap-3">
          {IV_LEVELS.map((lvl, i) => {
            const nextVal = IV_LEVELS[i + 1]?.value ?? Infinity
            const active = (btcIV * 100) >= lvl.value && nextVal > (btcIV * 100)
            return (
              <div
                key={lvl.value}
                className={`rounded-xl p-3 border ${active ? 'border-app-accent bg-app-accent/10' : 'border-app-border'}`}
              >
                <div className="text-xs font-bold font-mono" style={{ color: lvl.color }}>
                  {lvl.value}%
                </div>
                <div className="text-[10px] text-app-muted mt-0.5">{lvl.label}</div>
              </div>
            )
          })}
        </div>
        <div className="mt-3 text-[10px] text-app-muted">
          {deribitConnected
            ? 'Using Deribit volatility index as the primary IV source. All product APRs reflect real market conditions.'
            : 'Deribit disconnected — using Binance realized vol. APRs may differ from market prices.'}
        </div>
      </div>
    </div>
  )
}
