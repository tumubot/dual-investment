import React from 'react'
import { useApp } from '../../context/AppContext'

function WalletRow({ label, amount, unit, usdValue, color }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-app-border last:border-0">
      <div className="flex items-center gap-2">
        <div className={`w-7 h-7 rounded-full ${color} flex items-center justify-center text-xs font-bold text-white`}>
          {unit.slice(0, 1)}
        </div>
        <div>
          <div className="text-xs font-semibold text-app-text">{unit}</div>
          <div className="text-[10px] text-app-muted">{label}</div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-sm font-mono font-semibold text-app-text">
          {typeof amount === 'number'
            ? unit === 'USDT'
              ? amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
              : amount.toFixed(6)
            : '—'}
        </div>
        {usdValue !== null && (
          <div className="text-[10px] text-app-muted font-mono">
            ≈ ${usdValue.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Wallet() {
  const { wallet, prices, positions } = useApp()

  const lockedBTC = positions
    .filter(p => p.type === 'sell_high' && p.status === 'active')
    .reduce((s, p) => s + p.amount, 0)
  const lockedUSDT = positions
    .filter(p => p.type === 'buy_low' && p.status === 'active')
    .reduce((s, p) => s + p.amount, 0)

  const btcUSD = prices.BTC > 0 ? wallet.btc * prices.BTC : null
  const totalUSD = prices.BTC > 0
    ? wallet.usdt + wallet.btc * prices.BTC + lockedUSDT + lockedBTC * prices.BTC
    : null

  return (
    <div className="card h-full flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-app-text">Paper Wallet</h2>
        {totalUSD && (
          <span className="text-xs text-app-accent font-mono font-semibold">
            ≈ ${totalUSD.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </span>
        )}
      </div>

      <div className="flex-1 space-y-0">
        <WalletRow
          label="Available"
          unit="USDT"
          amount={wallet.usdt}
          usdValue={wallet.usdt}
          color="bg-app-green"
        />
        <WalletRow
          label="Available"
          unit="BTC"
          amount={wallet.btc}
          usdValue={btcUSD}
          color="bg-app-accent"
        />
      </div>

      {/* Locked collateral */}
      {(lockedBTC > 0 || lockedUSDT > 0) && (
        <div className="mt-3 pt-3 border-t border-app-border">
          <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Locked in Positions</div>
          <div className="space-y-1">
            {lockedBTC > 0 && (
              <div className="flex justify-between text-xs">
                <span className="text-app-muted">BTC (collateral)</span>
                <span className="font-mono text-app-accent">{lockedBTC.toFixed(6)}</span>
              </div>
            )}
            {lockedUSDT > 0 && (
              <div className="flex justify-between text-xs">
                <span className="text-app-muted">USDT (collateral)</span>
                <span className="font-mono text-app-accent">{lockedUSDT.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active positions mini */}
      <div className="mt-3 pt-3 border-t border-app-border">
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-app-hover rounded-lg p-2 text-center">
            <div className="text-xs font-bold text-app-text">{positions.filter(p => p.status === 'active').length}</div>
            <div className="text-[10px] text-app-muted">Active</div>
          </div>
          <div className="bg-app-hover rounded-lg p-2 text-center">
            <div className="text-xs font-bold text-app-green">
              {positions.length > 0
                ? `${(positions.reduce((s, p) => s + p.apr, 0) / positions.length).toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] text-app-muted">Avg APR</div>
          </div>
        </div>
      </div>
    </div>
  )
}
