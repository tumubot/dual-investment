import React from 'react'
import { useApp } from '../context/AppContext'

const NAV_ITEMS = [
  {
    id: 'user',
    label: 'My Dashboard',
    sublabel: 'Paper Trading',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
        <polyline points="9 22 9 12 15 12 15 22"/>
      </svg>
    ),
  },
  {
    id: 'exchange',
    label: 'Exchange',
    sublabel: 'Risk & Hedging',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
        <line x1="18" y1="20" x2="18" y2="10"/>
        <line x1="12" y1="20" x2="12" y2="4"/>
        <line x1="6" y1="20" x2="6" y2="14"/>
      </svg>
    ),
  },
]

export default function Sidebar({ activeView, setActiveView }) {
  const { prices, wallet, resetWallet } = useApp()

  return (
    <aside className="w-60 flex-shrink-0 bg-app-card border-r border-app-border flex flex-col">
      {/* Logo */}
      <div className="p-5 border-b border-app-border">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-app-accent rounded-lg flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-white">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
            </svg>
          </div>
          <div>
            <div className="font-bold text-sm text-app-text leading-none">Dual Investment</div>
            <div className="text-[10px] text-app-muted mt-0.5">Paper Trading Sim</div>
          </div>
        </div>
      </div>

      {/* Live Prices */}
      <div className="p-4 border-b border-app-border space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs text-app-muted font-mono">BTC/USDT</span>
          <div className="text-right">
            <div className={`text-sm font-bold font-mono ${prices.BTCChange >= 0 ? 'text-app-green' : 'text-app-red'}`}>
              {prices.BTC > 0 ? `$${prices.BTC.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
            </div>
            {prices.BTC > 0 && (
              <div className={`text-[10px] ${prices.BTCChange >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                {prices.BTCChange >= 0 ? '+' : ''}{prices.BTCChange.toFixed(2)}%
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-app-muted font-mono">ETH/USDT</span>
          <div className="text-right">
            <div className={`text-sm font-bold font-mono ${prices.ETHChange >= 0 ? 'text-app-green' : 'text-app-red'}`}>
              {prices.ETH > 0 ? `$${prices.ETH.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
            </div>
            {prices.ETH > 0 && (
              <div className={`text-[10px] ${prices.ETHChange >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                {prices.ETHChange >= 0 ? '+' : ''}{prices.ETHChange.toFixed(2)}%
              </div>
            )}
          </div>
        </div>
        {prices.BTC === 0 && (
          <div className="flex items-center gap-1.5 text-[10px] text-app-muted">
            <div className="w-1.5 h-1.5 rounded-full bg-app-accent animate-pulse" />
            Connecting to Binance…
          </div>
        )}
        {prices.BTC > 0 && (
          <div className="flex items-center gap-1.5 text-[10px] text-app-green">
            <div className="w-1.5 h-1.5 rounded-full bg-app-green" />
            Live
          </div>
        )}
        {prices.btcIVReady && (
          <div className="pt-2 mt-1 border-t border-app-border/50">
            <div className="text-[9px] text-app-muted uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>IV (live)</span>
              <span className={`text-[8px] font-bold ${prices.btcIVSource === 'deribit' ? 'text-app-accent' : 'text-app-muted'}`}>
                {prices.btcIVSource === 'deribit' ? 'DERIBIT' : 'BINANCE'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[10px] text-app-muted font-mono">BTC IV</span>
              <span className="text-[10px] font-bold font-mono text-app-accent">{(prices.btcIV * 100).toFixed(1)}%</span>
            </div>
            <div className="flex justify-between items-center mt-0.5">
              <span className="text-[10px] text-app-muted font-mono">ETH IV</span>
              <span className="text-[10px] font-bold font-mono text-app-accent">{(prices.ethIV * 100).toFixed(1)}%</span>
            </div>
          </div>
        )}
        {prices.BTC > 0 && !prices.btcIVReady && (
          <div className="pt-2 mt-1 border-t border-app-border/50 text-[10px] text-app-muted">
            IV warming up…
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map(item => (
          <button
            key={item.id}
            onClick={() => setActiveView(item.id)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all ${
              activeView === item.id
                ? 'bg-app-accent/10 text-app-accent border border-app-accent/30'
                : 'text-app-muted hover:text-app-text hover:bg-app-hover'
            }`}
          >
            <span className={activeView === item.id ? 'text-app-accent' : ''}>{item.icon}</span>
            <div>
              <div className="text-sm font-medium">{item.label}</div>
              <div className="text-[10px] opacity-60">{item.sublabel}</div>
            </div>
          </button>
        ))}
      </nav>

      {/* Wallet mini */}
      <div className="p-4 border-t border-app-border">
        <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Paper Wallet</div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-app-muted">USDT</span>
            <span className="font-mono text-app-text">{wallet.usdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-app-muted">BTC</span>
            <span className="font-mono text-app-text">{wallet.btc.toFixed(8)}</span>
          </div>
        </div>
        <button
          onClick={() => { if (confirm('Reset paper wallet to 10,000 USDT + 0.5 BTC?')) resetWallet() }}
          className="mt-3 w-full text-[10px] text-app-muted hover:text-app-red border border-app-border hover:border-app-red/50 rounded px-2 py-1 transition-colors"
        >
          Reset Wallet
        </button>
      </div>
    </aside>
  )
}
