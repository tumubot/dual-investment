import React, { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { blackScholes } from '../../utils/blackScholes'

const R = 0.05  // risk-free rate (must match products.js RISK_FREE)

// ── helpers ────────────────────────────────────────────────────────────────

function posNotional(position) {
  return position.type === 'sell_high'
    ? position.amount
    : position.amount / position.strikePrice
}

function posT(position) {
  return Math.max(
    (new Date(position.settlementDate).getTime() - Date.now()) / (365 * 24 * 3600 * 1000),
    1 / (365 * 24 * 60)
  )
}

// User Payout = notionalUSDT × offeredAPR × (daysLeft / 365)
function calcUserPayout(position, spot) {
  const notionalUSDT = position.type === 'sell_high'
    ? position.amount * spot
    : position.amount
  const daysLeft = Math.max(
    (new Date(position.settlementDate).getTime() - Date.now()) / 86400000,
    0
  )
  return notionalUSDT * (position.apr / 100) * (daysLeft / 365)
}

// ── Greeks ─────────────────────────────────────────────────────────────────

function getBSGreeks(position, spot, sigma) {
  const T        = posT(position)
  const notional = posNotional(position)
  const type     = position.type === 'sell_high' ? 'call' : 'put'
  const g        = blackScholes(spot, position.strikePrice, T, R, sigma, type)
  return {
    delta: -g.delta * notional,
    gamma: -g.gamma * notional,
    theta: -g.theta * notional,
    vega:  -g.vega  * notional,
    notional,
    iv: sigma * 100,
    deribitPremium: g.price * notional,
    markPrice: null,
    source: 'bs',
    instrumentName: null,
  }
}

function getDeribitGreeks(position, spot, instruments, tickers) {
  const currency   = position.asset
  const optionType = position.type === 'sell_high' ? 'call' : 'put'
  const instList   = (instruments[currency] || []).filter(i => i.option_type === optionType)
  if (!instList.length) return null

  const settlementMs = new Date(position.settlementDate).getTime()
  let bestInst = null, bestScore = Infinity

  for (const inst of instList) {
    const strikePct  = Math.abs(inst.strike - position.strikePrice) / position.strikePrice
    const expiryDays = Math.abs(inst.expiration_timestamp - settlementMs) / 86400000
    const score      = strikePct * 10 + expiryDays * 0.01
    if (score < bestScore) { bestScore = score; bestInst = inst }
  }

  if (!bestInst || Math.abs(bestInst.strike - position.strikePrice) / position.strikePrice > 0.15) {
    return null
  }

  const ticker = tickers[bestInst.instrument_name]
  if (!ticker?.greeks) return null

  const notional        = posNotional(position)
  const underlyingPrice = ticker.underlying_price || spot
  const deribitPremium  = ticker.mark_price * underlyingPrice * notional

  return {
    delta: -ticker.greeks.delta * notional,
    gamma: -ticker.greeks.gamma * notional,
    theta: -ticker.greeks.theta * notional,
    vega:  -ticker.greeks.vega  * notional,
    notional,
    iv: ticker.mark_iv ?? 0,
    deribitPremium,
    markPrice: ticker.mark_price,
    source: 'deribit',
    instrumentName: bestInst.instrument_name,
  }
}

// ── sub-components ─────────────────────────────────────────────────────────

function SourceBadge({ source, deribitConnected }) {
  if (source === 'deribit') {
    return (
      <span className="inline-flex items-center text-[9px] font-bold px-1.5 py-0.5 rounded bg-app-accent/20 text-app-accent border border-app-accent/30">
        DERIBIT
      </span>
    )
  }
  return (
    <div>
      <span className="inline-flex items-center text-[9px] font-bold px-1.5 py-0.5 rounded bg-app-border text-app-muted">
        BS
      </span>
      {deribitConnected && (
        <div className="text-[8px] text-app-muted mt-0.5">deribit iv</div>
      )}
    </div>
  )
}

function PremiumTh({ children, color }) {
  const cls =
    color === 'blue'  ? 'border-app-accent text-app-accent' :
    color === 'red'   ? 'border-app-red   text-app-red'   :
    'border-app-green text-app-green'
  return (
    <th className={`px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wider border-t-2 ${cls}`}>
      {children}
    </th>
  )
}

// ── main component ─────────────────────────────────────────────────────────

export default function OptionsBook() {
  const { positions, prices } = useApp()
  const {
    BTC: spot,
    btcIV, ethIV,
    deribitOptionTickers,
    deribitInstruments,
    deribitConnected,
  } = prices
  const liveSpot = spot || 1

  // Build per-row computed data
  const rows = useMemo(() => positions.map(pos => {
    const daysLeft = Math.max(
      (new Date(pos.settlementDate).getTime() - Date.now()) / 86400000,
      0
    )
    const sigma      = pos.asset === 'ETH' ? ethIV : btcIV
    const userPayout = calcUserPayout(pos, liveSpot)
    const g          = getDeribitGreeks(pos, liveSpot, deribitInstruments, deribitOptionTickers)
                    ?? getBSGreeks(pos, liveSpot, sigma)
    const edge       = g.deribitPremium - userPayout
    const edgePct    = g.deribitPremium > 0 ? (edge / g.deribitPremium) * 100 : 0
    return { pos, daysLeft, g, userPayout, edge, edgePct }
  }), [positions, liveSpot, btcIV, ethIV, deribitOptionTickers, deribitInstruments])

  // Portfolio totals
  const totals = useMemo(() => {
    const t = rows.reduce(
      (acc, { g, userPayout, edge }) => {
        acc.deribitPremium += g.deribitPremium
        acc.userPayout     += userPayout
        acc.edge           += edge
        return acc
      },
      { deribitPremium: 0, userPayout: 0, edge: 0 }
    )
    t.edgePct      = t.deribitPremium > 0 ? (t.edge / t.deribitPremium) * 100 : 0
    t.deribitCount = rows.filter(r => r.g.source === 'deribit').length
    t.bsCount      = rows.length - t.deribitCount
    t.underwaterN  = rows.filter(r => r.edge < 0).length
    return t
  }, [rows])

  const fmt    = (n, d = 2) => n.toLocaleString('en-US', { maximumFractionDigits: d })
  const fmtUSD = (n)        => `$${fmt(n)}`
  const sign   = (n)        => n >= 0 ? '+' : ''

  if (positions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <div className="text-sm text-app-muted">No open positions in options book</div>
        <div className="text-xs text-app-muted mt-1">User subscriptions will appear here</div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* ── Underwater alert banner ──────────────────────────────────────── */}
      {totals.underwaterN > 0 && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl border border-app-red/40 bg-app-red/8">
          <div className="flex-shrink-0 mt-0.5">
            <div className="w-5 h-5 rounded-full bg-app-red/20 border border-app-red/50 flex items-center justify-center">
              <span className="text-app-red text-[10px] font-bold">!</span>
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-app-red mb-1">
              {totals.underwaterN} Underwater Position{totals.underwaterN !== 1 ? 's' : ''} — Edge Negative
            </div>
            <div className="text-[10px] text-app-muted leading-relaxed">
              {totals.underwaterN} position{totals.underwaterN !== 1 ? 's have' : ' has'} a negative edge (User Payout &gt; Deribit Premium).
              This means the exchange is paying users more than the market fair value for this option.
              These positions were likely created before the 15% margin spread was applied.
              Highlighted in red below.
            </div>
          </div>
          <div className="flex-shrink-0 text-right">
            <div className="text-app-red text-sm font-bold font-mono">
              {sign(totals.edge)}{fmtUSD(Math.abs(totals.edge))}
            </div>
            <div className="text-[9px] text-app-muted">total edge</div>
          </div>
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-app-text">Options Book</h2>
        <div className="flex items-center gap-3 text-[10px] text-app-muted">
          <span>Exchange is SHORT all positions · 15% margin spread applied</span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-app-accent inline-block" />
            DERIBIT Greeks + mark price
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-app-border inline-block" />
            BS + {deribitConnected ? 'Deribit IV index' : 'realized IV'}
          </span>
        </div>
      </div>

      <div className="overflow-auto">
        <table className="w-full min-w-[1280px]">
          <thead>
            {/* Group header row */}
            <tr>
              <th colSpan={10} />
              <th
                colSpan={3}
                className="px-3 pt-2 pb-0 text-center text-[9px] font-bold uppercase tracking-widest text-app-muted border-t border-l border-r border-app-border rounded-t"
              >
                Premium Analysis
              </th>
              <th />
            </tr>
            {/* Column headers */}
            <tr className="border-b border-app-border">
              {['Instrument','Type','Strike','Expiry','Notional','IV','Delta','Gamma','Theta','Vega'].map(h => (
                <th key={h} className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                  {h}
                </th>
              ))}
              <PremiumTh color="blue">
                Deribit Premium
                <div className="text-[8px] font-normal normal-case text-app-accent/70">market fair value</div>
              </PremiumTh>
              <PremiumTh color="red">
                User Payout
                <div className="text-[8px] font-normal normal-case text-app-red/70">exchange cost</div>
              </PremiumTh>
              <PremiumTh color="green">
                Edge
                <div className="text-[8px] font-normal normal-case text-app-green/70">market − cost</div>
              </PremiumTh>
              <th className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                Source
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.map(({ pos, daysLeft, g, userPayout, edge, edgePct }) => {
              const isSellHigh   = pos.type === 'sell_high'
              const isUnderwater = edge < 0
              const hasFairAPR   = pos.fairAPR != null && pos.fairAPR !== pos.apr

              return (
                <tr
                  key={pos.id}
                  className={`border-b transition-colors ${
                    isUnderwater
                      ? 'border-app-red/30 bg-app-red/5 hover:bg-app-red/8'
                      : 'border-app-border hover:bg-app-hover/50'
                  }`}
                >
                  {/* Instrument */}
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <div className="text-xs font-mono text-app-text">
                        {pos.asset}-{new Date(pos.settlementDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}-{pos.strikePrice.toLocaleString()}
                      </div>
                      {isUnderwater && (
                        <span className="inline-flex items-center text-[8px] font-bold px-1 py-0.5 rounded bg-app-red/20 text-app-red border border-app-red/40">
                          UNDERWATER
                        </span>
                      )}
                    </div>
                    {g.instrumentName && (
                      <div className="text-[9px] text-app-muted font-mono truncate max-w-[140px]" title={g.instrumentName}>
                        ≈ {g.instrumentName}
                      </div>
                    )}
                    <div className={`text-[10px] ${isSellHigh ? 'text-app-red' : 'text-app-green'}`}>
                      {isSellHigh ? 'Covered Call' : 'Cash-Secured Put'}
                    </div>
                  </td>

                  {/* Type */}
                  <td className="px-3 py-2.5">
                    <span className={`badge ${isSellHigh ? 'badge-red' : 'badge-green'}`}>
                      {isSellHigh ? 'CALL' : 'PUT'}
                    </span>
                  </td>

                  {/* Strike */}
                  <td className="px-3 py-2.5 text-xs font-mono text-app-text">
                    ${pos.strikePrice.toLocaleString()}
                  </td>

                  {/* Expiry */}
                  <td className="px-3 py-2.5 text-xs text-app-muted">
                    {new Date(pos.settlementDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    <div className="text-[10px]">{daysLeft.toFixed(1)}d left</div>
                  </td>

                  {/* Notional */}
                  <td className="px-3 py-2.5 text-xs font-mono text-app-text">
                    {g.notional.toFixed(4)} {pos.asset}
                  </td>

                  {/* IV */}
                  <td className="px-3 py-2.5 text-xs font-mono text-app-accent">
                    {g.iv.toFixed(1)}%
                    <div className="text-[9px] text-app-muted">
                      {g.source === 'deribit' ? 'mark iv' : deribitConnected ? 'deribit idx' : 'realized'}
                    </div>
                  </td>

                  {/* Greeks */}
                  <td className={`px-3 py-2.5 text-xs font-mono ${g.delta >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                    {g.delta.toFixed(4)}
                  </td>
                  <td className={`px-3 py-2.5 text-xs font-mono ${g.gamma >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                    {g.gamma.toFixed(6)}
                  </td>
                  <td className={`px-3 py-2.5 text-xs font-mono ${g.theta >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                    {g.theta.toFixed(4)}
                  </td>
                  <td className={`px-3 py-2.5 text-xs font-mono ${g.vega >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                    {g.vega.toFixed(4)}
                  </td>

                  {/* Deribit Premium — market fair value, blue */}
                  <td className="px-3 py-2.5 text-xs font-mono border-l border-app-border/50">
                    <span className="text-app-accent font-semibold">{fmtUSD(g.deribitPremium)}</span>
                    <div className="text-[9px] text-app-muted">
                      {g.markPrice != null
                        ? `${(g.markPrice * 100).toFixed(3)}% mark`
                        : `BS r=${(R * 100).toFixed(0)}%`}
                    </div>
                    {/* Fair APR equivalent */}
                    {pos.fairAPR != null && (
                      <div className="text-[8px] text-app-accent/60 font-mono">
                        fair: {pos.fairAPR.toFixed(2)}% APR
                      </div>
                    )}
                  </td>

                  {/* User Payout — exchange's cost to the user, red */}
                  <td className="px-3 py-2.5 text-xs font-mono">
                    <span className={`font-semibold ${isUnderwater ? 'text-app-red' : 'text-[#FF4B55]'}`}>
                      {fmtUSD(userPayout)}
                    </span>
                    {/* Offered APR */}
                    <div className="text-[9px] text-app-muted">
                      {pos.apr.toFixed(2)}% APR · {daysLeft.toFixed(1)}d
                    </div>
                    {/* Margin spread info */}
                    {hasFairAPR && (
                      <div className="text-[8px] text-app-muted font-mono">
                        spread: {pos.marginSpread ?? 15}% off fair
                      </div>
                    )}
                  </td>

                  {/* Edge = Deribit Premium − User Payout */}
                  <td className="px-3 py-2.5 text-xs font-mono border-r border-app-border/50">
                    <span className={`font-bold ${edge >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                      {sign(edge)}{fmtUSD(edge)}
                    </span>
                    <div className={`text-[9px] font-semibold ${edge >= 0 ? 'text-app-green/70' : 'text-app-red/70'}`}>
                      ({sign(edgePct)}{edgePct.toFixed(1)}%)
                    </div>
                    <div className="text-[8px] text-app-muted">
                      {edge >= 0 ? '↑ profitable' : '↓ underwater'}
                    </div>
                  </td>

                  {/* Source badge */}
                  <td className="px-3 py-2.5">
                    <SourceBadge source={g.source} deribitConnected={deribitConnected} />
                  </td>
                </tr>
              )
            })}

            {/* ── Totals row ─────────────────────────────────────────────── */}
            <tr className="border-t-2 border-app-border bg-app-card/60">
              <td colSpan={10} className="px-3 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-app-text uppercase tracking-wider">
                    Portfolio Total
                  </span>
                  <span className="text-[10px] text-app-muted">
                    {positions.length} position{positions.length !== 1 ? 's' : ''}
                  </span>
                  {totals.deribitCount > 0 && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-app-accent/20 text-app-accent border border-app-accent/30 font-bold">
                      {totals.deribitCount} DERIBIT
                    </span>
                  )}
                  {totals.bsCount > 0 && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-app-border text-app-muted font-bold">
                      {totals.bsCount} BS
                    </span>
                  )}
                  {totals.underwaterN > 0 && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-app-red/20 text-app-red border border-app-red/40 font-bold">
                      {totals.underwaterN} UNDERWATER
                    </span>
                  )}
                </div>
              </td>

              <td className="px-3 py-3 border-l border-app-border/50">
                <div className="text-sm font-bold font-mono text-app-accent">
                  {fmtUSD(totals.deribitPremium)}
                </div>
                <div className="text-[9px] text-app-muted">total market rate</div>
              </td>

              <td className="px-3 py-3">
                <div className="text-sm font-bold font-mono text-[#FF4B55]">
                  {fmtUSD(totals.userPayout)}
                </div>
                <div className="text-[9px] text-app-muted">total exchange cost</div>
              </td>

              <td className="px-3 py-3 border-r border-app-border/50">
                <div className={`text-sm font-bold font-mono ${totals.edge >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                  {sign(totals.edge)}{fmtUSD(totals.edge)}
                </div>
                <div className={`text-[10px] font-semibold ${totals.edge >= 0 ? 'text-app-green/80' : 'text-app-red/80'}`}>
                  ({sign(totals.edgePct)}{totals.edgePct.toFixed(1)}%) {totals.edge >= 0 ? '↑ in profit' : '↓ underwater'}
                </div>
              </td>

              <td />
            </tr>
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div className="p-3 rounded-lg bg-app-card border border-app-border text-[10px] text-app-muted space-y-1">
        <div>
          <span className="font-semibold text-app-accent">Deribit Premium</span> — Market fair value (BS σ = {deribitConnected ? 'Deribit IV index' : 'Binance realized IV'}, r = {(R * 100).toFixed(0)}%).
          Uses Deribit mark price when an exact instrument match exists.
          Also shows the equivalent <span className="font-mono">fair APR</span> at time of subscription.
        </div>
        <div>
          <span className="font-semibold text-[#FF4B55]">User Payout</span> — Notional USDT × Offered APR × (days remaining / 365).
          Offered APR = Fair APR × (1 − 15% margin spread). Always lower than fair value.
        </div>
        <div>
          <span className="font-semibold text-app-green">Edge</span> = Deribit Premium − User Payout.
          Should always be <span className="text-app-green">positive (green)</span> for positions created with margin spread applied.
          <span className="text-app-red ml-1">Red / UNDERWATER</span> = legacy positions from before margin fix, or large IV moves post-subscription.
        </div>
      </div>
    </div>
  )
}
