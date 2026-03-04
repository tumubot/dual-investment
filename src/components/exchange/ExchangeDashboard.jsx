import React, { useState } from 'react'
import OptionsBook from './OptionsBook'
import GreeksPanel from './GreeksPanel'
import HedgingPanel from './HedgingPanel'
import PremiumRevenue from './PremiumRevenue'
import SettlementQueue from './SettlementQueue'
import RiskDashboard from './RiskDashboard'
import ProductIssuance from './ProductIssuance'
import IVChart from './IVChart'
import ExchangePnL from './ExchangePnL'
import VolSurface from './VolSurface'
import MarginSettings from './MarginSettings'
import { useApp } from '../../context/AppContext'

const TABS = [
  { id: 'options',    label: 'Options Book' },
  { id: 'pnl',        label: 'Exchange P&L' },
  { id: 'greeks',     label: 'Greeks' },
  { id: 'hedging',    label: 'Hedging' },
  { id: 'iv',         label: 'IV Chart' },
  { id: 'volsurface', label: 'Vol Surface' },
  { id: 'revenue',    label: 'Revenue' },
  { id: 'settlement', label: 'Settlement Queue' },
  { id: 'risk',       label: 'VAR & Risk' },
  { id: 'issuance',   label: 'Issue Products' },
  { id: 'margins',    label: 'Margin Settings' },
]

function FeedDot({ connected, label }) {
  return (
    <div className="flex items-center gap-1">
      <div
        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
          connected ? 'bg-app-green' : 'bg-app-red'
        }`}
      />
      <span className={`text-[10px] ${connected ? 'text-app-green' : 'text-app-red'}`}>
        {label}
      </span>
    </div>
  )
}

export default function ExchangeDashboard() {
  const [tab, setTab] = useState('options')
  const { positions, prices } = useApp()

  const ivSourceBadge = (source) =>
    source === 'deribit'
      ? <span className="text-[8px] text-app-accent font-semibold ml-1">DERIBIT</span>
      : <span className="text-[8px] text-app-muted ml-1">BINANCE</span>

  return (
    <div className="flex flex-col h-full p-5 gap-4 overflow-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-app-text">Exchange Dashboard</h1>
          <p className="text-xs text-app-muted mt-0.5">Options risk, hedging & product management</p>
        </div>

        <div className="flex gap-4 items-center">
          {/* Feed connection status */}
          <div className="bg-app-card border border-app-border rounded-lg px-3 py-1.5 flex flex-col gap-1">
            <FeedDot connected={prices.binanceConnected} label="Binance Live" />
            <FeedDot
              connected={prices.deribitConnected}
              label={prices.deribitConnected ? 'Deribit Live' : 'Deribit Disconnected'}
            />
          </div>

          {/* Live IV badges */}
          <div className="flex gap-2">
            <div className="bg-app-card border border-app-border rounded-lg px-3 py-1.5 text-center">
              <div className="text-[10px] text-app-muted flex items-center justify-center gap-1">
                BTC IV {ivSourceBadge(prices.btcIVSource)}
              </div>
              <div className={`text-sm font-bold font-mono ${prices.btcIVReady ? 'text-app-accent' : 'text-app-muted'}`}>
                {prices.btcIVReady ? `${(prices.btcIV * 100).toFixed(1)}%` : '…'}
              </div>
            </div>
            <div className="bg-app-card border border-app-border rounded-lg px-3 py-1.5 text-center">
              <div className="text-[10px] text-app-muted flex items-center justify-center gap-1">
                ETH IV {ivSourceBadge(prices.ethIVSource)}
              </div>
              <div className={`text-sm font-bold font-mono ${prices.ethIVReady ? 'text-app-green' : 'text-app-muted'}`}>
                {prices.ethIVReady ? `${(prices.ethIV * 100).toFixed(1)}%` : '…'}
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs text-app-muted">Open Positions</div>
            <div className="text-lg font-bold font-mono text-app-accent">{positions.length}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-app-muted flex items-center justify-end gap-1">
              BTC Spot <span className="text-[8px] text-app-muted">BINANCE</span>
            </div>
            <div className={`text-lg font-bold font-mono ${prices.BTCChange >= 0 ? 'text-app-green' : 'text-app-red'}`}>
              {prices.BTC > 0 ? `$${prices.BTC.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 flex-shrink-0 overflow-x-auto border-b border-app-border pb-3">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-shrink-0 ${tab === t.id ? 'tab-active' : 'tab-inactive'}`}
          >
            {t.label}
            {t.id === 'iv' && prices.btcIVReady && (
              <span className="ml-1 w-1.5 h-1.5 rounded-full bg-app-green inline-block" />
            )}
            {t.id === 'volsurface' && prices.deribitConnected && (
              <span className="ml-1 w-1.5 h-1.5 rounded-full bg-app-accent inline-block" />
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto">
        {tab === 'options'    && <OptionsBook />}
        {tab === 'pnl'        && <ExchangePnL />}
        {tab === 'greeks'     && <GreeksPanel />}
        {tab === 'hedging'    && <HedgingPanel />}
        {tab === 'iv'         && <IVChart />}
        {tab === 'volsurface' && <VolSurface />}
        {tab === 'revenue'    && <PremiumRevenue />}
        {tab === 'settlement' && <SettlementQueue />}
        {tab === 'risk'       && <RiskDashboard />}
        {tab === 'issuance'   && <ProductIssuance />}
        {tab === 'margins'    && <MarginSettings />}
      </div>
    </div>
  )
}
