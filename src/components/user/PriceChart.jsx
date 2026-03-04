import React, { useState, useRef, useEffect } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { useApp } from '../../context/AppContext'

const ASSETS = ['BTC', 'ETH']

function CustomTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-app-card border border-app-border rounded-lg px-3 py-2 shadow-xl">
      <div className="text-[10px] text-app-muted mb-1">
        {new Date(d.time).toLocaleTimeString()}
      </div>
      <div className="text-sm font-mono font-semibold text-app-text">
        ${d.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </div>
    </div>
  )
}

export default function PriceChart() {
  const { prices } = useApp()
  const [asset, setAsset] = useState('BTC')
  const prevRef = useRef(null)
  const [flash, setFlash] = useState(null)

  const history = asset === 'BTC' ? prices.BTCHistory : prices.ETHHistory
  const currentPrice = asset === 'BTC' ? prices.BTC : prices.ETH
  const change = asset === 'BTC' ? prices.BTCChange : prices.ETHChange
  const prev = asset === 'BTC' ? prices.BTCPrev : prices.ETHPrev

  useEffect(() => {
    if (currentPrice > 0 && prevRef.current !== null && prevRef.current !== currentPrice) {
      setFlash(currentPrice > prevRef.current ? 'up' : 'down')
      const t = setTimeout(() => setFlash(null), 400)
      return () => clearTimeout(t)
    }
    prevRef.current = currentPrice
  }, [currentPrice])

  const isUp = change >= 0
  const strokeColor = isUp ? '#00C087' : '#FF4B55'
  const gradientId = `grad-${asset}`

  // Calculate domain with padding
  const prices_ = history.map(h => h.price)
  const minP = prices_.length ? Math.min(...prices_) * 0.9995 : 0
  const maxP = prices_.length ? Math.max(...prices_) * 1.0005 : 100

  const displayData = history.slice(-100)

  return (
    <div className="card h-full flex flex-col" style={{ minHeight: 200 }}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            {ASSETS.map(a => (
              <button
                key={a}
                onClick={() => setAsset(a)}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  asset === a
                    ? 'bg-app-accent text-white'
                    : 'text-app-muted hover:text-app-text'
                }`}
              >
                {a}/USDT
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`text-lg font-bold font-mono transition-colors ${
                flash === 'up' ? 'text-app-green' : flash === 'down' ? 'text-app-red' : 'text-app-text'
              }`}
            >
              {currentPrice > 0
                ? `$${currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : '—'}
            </span>
            {currentPrice > 0 && (
              <span className={`text-xs font-semibold ${isUp ? 'text-app-green' : 'text-app-red'}`}>
                {isUp ? '▲' : '▼'} {Math.abs(change).toFixed(2)}%
              </span>
            )}
          </div>
        </div>
        <div className="text-[10px] text-app-muted">Last 100 ticks (live)</div>
      </div>

      {/* Chart */}
      <div className="flex-1" style={{ minHeight: 120 }}>
        {displayData.length < 2 ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center">
              <div className="w-6 h-6 border-2 border-app-accent border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <div className="text-xs text-app-muted">Connecting to live feed…</div>
            </div>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={displayData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={0.2} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
              <XAxis
                dataKey="time"
                tickFormatter={t => new Date(t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                tick={{ fontSize: 9, fill: '#8A9BB0' }}
                interval="preserveStartEnd"
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                domain={[minP, maxP]}
                tickFormatter={v => `$${(v / 1000).toFixed(1)}k`}
                tick={{ fontSize: 9, fill: '#8A9BB0' }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="price"
                stroke={strokeColor}
                strokeWidth={1.5}
                fill={`url(#${gradientId})`}
                dot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
