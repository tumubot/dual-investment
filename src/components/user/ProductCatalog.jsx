import React, { useState } from 'react'
import { useApp } from '../../context/AppContext'
import SubscribeModal from './SubscribeModal'

const TENOR_LABELS = { 3: '3D', 7: '7D', 14: '14D', 30: '30D' }

function APRBadge({ apr }) {
  return (
    <span className="text-sm font-bold font-mono px-2 py-0.5 rounded text-app-accent bg-app-accent/10">
      {apr.toFixed(2)}% APR
    </span>
  )
}

function ProductCard({ product, onSubscribe, btcPrice }) {
  const isSellHigh = product.type === 'sell_high'
  const pctDiff = btcPrice > 0
    ? ((product.strikePrice - btcPrice) / btcPrice * 100)
    : 0
  const absDiff = Math.abs(pctDiff)

  const aggressiveLevel =
    absDiff <= 3 ? 'Aggressive' :
    absDiff <= 7 ? 'Moderate' :
    absDiff <= 12 ? 'Conservative' :
    'Very Conservative'

  const aggressiveColor =
    absDiff <= 3 ? 'text-[#3772FF]' :
    absDiff <= 7 ? 'text-app-accent' :
    absDiff <= 12 ? 'text-app-green' :
    'text-app-muted'

  return (
    <div className="bg-app-card border border-app-border rounded-xl p-4 hover:border-app-accent/40 transition-all cursor-pointer group"
         onClick={() => onSubscribe(product)}>
      {/* Type header */}
      <div className="flex items-center justify-between mb-3">
        <div className={`flex items-center gap-1.5 text-xs font-semibold ${isSellHigh ? 'text-app-red' : 'text-app-green'}`}>
          <span>{isSellHigh ? '↑' : '↓'}</span>
          <span>{isSellHigh ? 'Sell High' : 'Buy Low'}</span>
          {product.isCustom && (
            <span className="ml-1 bg-app-purple/20 text-app-purple px-1 rounded text-[10px]">Custom</span>
          )}
        </div>
        <span className="badge-muted">{product.asset}</span>
      </div>

      {/* Strike */}
      <div className="mb-3">
        <div className="text-[10px] text-app-muted mb-0.5">Target Price</div>
        <div className="text-base font-bold font-mono text-app-text">
          ${product.strikePrice.toLocaleString('en-US')}
        </div>
        <div className="text-[10px] text-app-muted font-mono">
          {pctDiff > 0 ? '+' : ''}{pctDiff.toFixed(2)}% from market
        </div>
      </div>

      {/* APR + Tenor + IV */}
      <div className="flex items-center justify-between mb-3">
        <APRBadge apr={product.apr} />
        <div className="flex items-center gap-1.5">
          <span className="badge-muted">{TENOR_LABELS[product.tenor] || `${product.tenor}D`}</span>
          <span className="text-[10px] font-mono text-app-muted">IV {(product.iv * 100).toFixed(1)}%</span>
        </div>
      </div>

      {/* Aggressiveness */}
      <div className="flex items-center justify-between text-[10px]">
        <span className={aggressiveColor}>{aggressiveLevel}</span>
        <span className="text-app-muted">
          {isSellHigh
            ? `Deposit BTC → ${pctDiff >= 0 ? 'USDT' : 'BTC'}`
            : `Deposit USDT → ${pctDiff <= 0 ? 'BTC' : 'USDT'}`}
        </span>
      </div>

      {/* Settlement */}
      <div className="mt-3 pt-2.5 border-t border-app-border text-[10px] text-app-muted">
        Settles: {new Date(product.settlementDate).toLocaleDateString('en-US', {
          month: 'short', day: 'numeric', year: 'numeric'
        })}
      </div>

      {/* Subscribe overlay */}
      <div className="mt-3 opacity-0 group-hover:opacity-100 transition-opacity">
        <button className="btn-primary w-full text-xs py-1.5">Subscribe →</button>
      </div>
    </div>
  )
}

export default function ProductCatalog() {
  const { products, prices } = useApp()
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [typeFilter, setTypeFilter] = useState('all')
  const [assetFilter, setAssetFilter] = useState('all')
  const [tenorFilter, setTenorFilter] = useState('all')

  const filtered = products.filter(p => {
    if (typeFilter !== 'all' && p.type !== typeFilter) return false
    if (assetFilter !== 'all' && p.asset !== assetFilter) return false
    if (tenorFilter !== 'all' && p.tenor !== parseInt(tenorFilter)) return false
    return true
  })

  if (prices.BTC === 0) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-app-accent border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <div className="text-sm text-app-muted">Loading products…</div>
          <div className="text-xs text-app-muted mt-1">Waiting for live BTC price</div>
        </div>
      </div>
    )
  }

  return (
    <div>
      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex gap-1 bg-app-card border border-app-border rounded-lg p-1">
          {['all', 'sell_high', 'buy_low'].map(f => (
            <button
              key={f}
              onClick={() => setTypeFilter(f)}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                typeFilter === f ? 'bg-app-accent text-white' : 'text-app-muted hover:text-app-text'
              }`}
            >
              {f === 'all' ? 'All Types' : f === 'sell_high' ? 'Sell High ↑' : 'Buy Low ↓'}
            </button>
          ))}
        </div>
        <div className="flex gap-1 bg-app-card border border-app-border rounded-lg p-1">
          {['all', 'BTC', 'ETH'].map(f => (
            <button
              key={f}
              onClick={() => setAssetFilter(f)}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                assetFilter === f ? 'bg-app-accent text-white' : 'text-app-muted hover:text-app-text'
              }`}
            >
              {f === 'all' ? 'All Assets' : f}
            </button>
          ))}
        </div>
        <div className="flex gap-1 bg-app-card border border-app-border rounded-lg p-1">
          {['all', '3', '7', '14', '30'].map(f => (
            <button
              key={f}
              onClick={() => setTenorFilter(f)}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                tenorFilter === f ? 'bg-app-accent text-white' : 'text-app-muted hover:text-app-text'
              }`}
            >
              {f === 'all' ? 'All Tenors' : `${f}D`}
            </button>
          ))}
        </div>
        <div className="ml-auto text-xs text-app-muted self-center">
          {filtered.length} products
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 pb-4">
        {filtered.map(product => (
          <ProductCard
            key={product.id}
            product={product}
            onSubscribe={setSelectedProduct}
            btcPrice={prices.BTC}
          />
        ))}
      </div>

      {selectedProduct && (
        <SubscribeModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  )
}
