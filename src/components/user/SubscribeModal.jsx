import React, { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'

const TENOR_LABELS = { 3: '3 Days', 7: '7 Days', 14: '14 Days', 30: '30 Days' }

export default function SubscribeModal({ product, onClose }) {
  const { wallet, prices, subscribe } = useApp()
  const [amount, setAmount] = useState('')
  const [step, setStep] = useState(1) // 1: enter amount, 2: confirm
  const [submitted, setSubmitted] = useState(false)

  const isSellHigh = product.type === 'sell_high'
  const maxAmount = isSellHigh ? wallet.btc : wallet.usdt
  const depositAsset = isSellHigh ? 'BTC' : 'USDT'
  const currentBTCPrice = prices.BTC

  const parsedAmount = parseFloat(amount) || 0

  const payout = useMemo(() => {
    if (parsedAmount <= 0) return null
    const interest = parsedAmount * (product.apr / 100) * (product.tenor / 365)
    if (isSellHigh) {
      const exercised = parsedAmount * product.strikePrice * (1 + product.apr / 100 * product.tenor / 365)
      const expired = parsedAmount * (1 + product.apr / 100 * product.tenor / 365)
      return {
        exercised: { amount: exercised, asset: 'USDT', label: 'If price ≥ target' },
        expired: { amount: expired, asset: 'BTC', label: 'If price < target' },
      }
    } else {
      const exercised = (parsedAmount / product.strikePrice) * (1 + product.apr / 100 * product.tenor / 365)
      const expired = parsedAmount * (1 + product.apr / 100 * product.tenor / 365)
      return {
        exercised: { amount: exercised, asset: 'BTC', label: 'If price ≤ target' },
        expired: { amount: expired, asset: 'USDT', label: 'If price > target' },
      }
    }
  }, [parsedAmount, product, isSellHigh])

  const usdValue = isSellHigh && currentBTCPrice > 0
    ? parsedAmount * currentBTCPrice
    : parsedAmount

  const isValid = parsedAmount > 0 && parsedAmount <= maxAmount

  const error =
    parsedAmount > maxAmount ? `Insufficient ${depositAsset} balance` :
    parsedAmount > 0 && parsedAmount < (isSellHigh ? 0.0001 : 10) ? `Minimum: ${isSellHigh ? '0.0001 BTC' : '10 USDT'}` :
    null

  function handleConfirm() {
    if (!isValid) return
    subscribe(product, parsedAmount)
    setSubmitted(true)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-app-card border border-app-border rounded-2xl w-full max-w-md shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-app-border">
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-sm font-bold ${isSellHigh ? 'text-app-red' : 'text-app-green'}`}>
                {isSellHigh ? '↑ Sell High' : '↓ Buy Low'}
              </span>
              <span className="badge-muted">{product.asset}</span>
              <span className="badge-accent">{product.apr.toFixed(2)}% APR</span>
            </div>
            <div className="text-xs text-app-muted mt-1">
              Target: ${product.strikePrice.toLocaleString()} · {TENOR_LABELS[product.tenor] || `${product.tenor}D`}
            </div>
          </div>
          <button onClick={onClose} className="text-app-muted hover:text-app-text transition-colors text-xl leading-none">&times;</button>
        </div>

        {submitted ? (
          /* Success screen */
          <div className="p-8 text-center">
            <div className="w-16 h-16 bg-app-green/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg viewBox="0 0 24 24" fill="none" stroke="#00C087" strokeWidth="2.5" className="w-8 h-8">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <div className="text-lg font-bold text-app-text mb-1">Subscribed!</div>
            <div className="text-sm text-app-muted mb-1">
              {parsedAmount.toLocaleString(undefined, { maximumFractionDigits: 6 })} {depositAsset} locked
            </div>
            <div className="text-xs text-app-muted">
              Settles {new Date(product.settlementDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
            <button onClick={onClose} className="btn-primary mt-6 w-full">Done</button>
          </div>
        ) : step === 1 ? (
          /* Step 1: Enter amount */
          <div className="p-5 space-y-4">
            <div>
              <label className="label">Amount to Deposit ({depositAsset})</label>
              <div className="relative">
                <input
                  type="number"
                  className="input pr-20"
                  placeholder={isSellHigh ? '0.0000' : '0.00'}
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  step={isSellHigh ? '0.0001' : '10'}
                  min="0"
                  max={maxAmount}
                  autoFocus
                />
                <button
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-app-accent hover:underline"
                  onClick={() => setAmount(maxAmount.toString())}
                >
                  MAX
                </button>
              </div>
              {error && <div className="text-xs text-app-red mt-1">{error}</div>}
              <div className="text-xs text-app-muted mt-1">
                Available: {maxAmount.toFixed(isSellHigh ? 8 : 2)} {depositAsset}
                {usdValue > 0 && ` ≈ $${usdValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
              </div>
            </div>

            {/* Payout preview */}
            {payout && parsedAmount > 0 && (
              <div className="bg-app-hover rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold text-app-muted uppercase tracking-wider">Settlement Preview</div>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-app-muted">{payout.exercised.label}</span>
                    <span className="text-xs font-mono font-semibold text-app-green">
                      {payout.exercised.asset === 'USDT'
                        ? `$${payout.exercised.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : `${payout.exercised.amount.toFixed(6)} BTC`}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-app-muted">{payout.expired.label}</span>
                    <span className="text-xs font-mono font-semibold text-app-accent">
                      {payout.expired.asset === 'USDT'
                        ? `$${payout.expired.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : `${payout.expired.amount.toFixed(6)} BTC`}
                    </span>
                  </div>
                </div>
                <div className="text-[10px] text-app-muted border-t border-app-border pt-2">
                  Interest: {(parsedAmount * product.apr / 100 * product.tenor / 365).toLocaleString(undefined, { maximumFractionDigits: 6 })} {depositAsset} over {product.tenor} days
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
              <button
                onClick={() => setStep(2)}
                disabled={!isValid}
                className={`btn-primary text-sm ${!isValid ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                Review Order
              </button>
            </div>
          </div>
        ) : (
          /* Step 2: Confirm */
          <div className="p-5 space-y-4">
            <div className="bg-app-hover rounded-xl divide-y divide-app-border">
              {[
                ['Type', isSellHigh ? 'Sell High (Covered Call)' : 'Buy Low (Cash-Secured Put)'],
                ['Asset', product.asset],
                ['Deposit', `${parsedAmount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${depositAsset}`],
                ['Target Price', `$${product.strikePrice.toLocaleString()}`],
                ['APR', `${product.apr.toFixed(4)}%`],
                ['Tenor', `${product.tenor} days`],
                ['Settlement Date', new Date(product.settlementDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between px-4 py-2.5 text-xs">
                  <span className="text-app-muted">{k}</span>
                  <span className="font-semibold text-app-text">{v}</span>
                </div>
              ))}
            </div>

            <div className="bg-app-accent/10 border border-app-accent/30 rounded-xl p-3 text-xs text-app-muted">
              <strong className="text-app-accent">Note:</strong> Your {depositAsset} will be locked until settlement.
              At expiry, the fixing price (live market price) will determine the outcome.
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setStep(1)} className="btn-secondary text-sm">Back</button>
              <button onClick={handleConfirm} className="btn-primary text-sm">Confirm Subscribe</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
