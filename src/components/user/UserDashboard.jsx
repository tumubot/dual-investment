import React, { useState } from 'react'
import Wallet from './Wallet'
import PriceChart from './PriceChart'
import ProductCatalog from './ProductCatalog'
import ActivePositions from './ActivePositions'
import HistoryTab from './HistoryTab'
import { useApp } from '../../context/AppContext'

const TABS = [
  { id: 'products', label: 'Products' },
  { id: 'positions', label: 'Active Positions' },
  { id: 'history', label: 'History' },
]

export default function UserDashboard() {
  const [tab, setTab] = useState('products')
  const { positions, history } = useApp()

  return (
    <div className="flex flex-col h-full p-5 gap-4 overflow-auto">
      {/* Header row */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-app-text">Dual Investment</h1>
          <p className="text-xs text-app-muted mt-0.5">Paper trading simulation — earn yield on BTC & USDT</p>
        </div>
        <div className="flex gap-2 items-center text-xs text-app-muted">
          <span className="badge-muted">Paper Trading</span>
        </div>
      </div>

      {/* Top row: Chart + Wallet */}
      <div className="grid grid-cols-3 gap-4 flex-shrink-0">
        <div className="col-span-2">
          <PriceChart />
        </div>
        <div>
          <Wallet />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 flex-shrink-0 border-b border-app-border pb-3">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={tab === t.id ? 'tab-active' : 'tab-inactive'}
          >
            {t.label}
            {t.id === 'positions' && positions.length > 0 && (
              <span className="ml-1.5 bg-app-accent text-white text-[10px] rounded-full px-1.5 py-0.5 font-bold">
                {positions.length}
              </span>
            )}
            {t.id === 'history' && history.length > 0 && (
              <span className="ml-1.5 bg-app-border text-app-muted text-[10px] rounded-full px-1.5 py-0.5">
                {history.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0">
        {tab === 'products' && <ProductCatalog />}
        {tab === 'positions' && <ActivePositions />}
        {tab === 'history' && <HistoryTab />}
      </div>
    </div>
  )
}
