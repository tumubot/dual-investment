import React, { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { blackScholes } from '../../utils/blackScholes'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'

const HEDGE_FEE  = 0.0004   // 4bps futures hedge cost
const HEDGE_EFF  = 0.90     // 90% hedge efficiency on settlement

// ── Formatting helpers ────────────────────────────────────────────────────────
function fmtUSD(v, decimals = 0) {
  const sign = v >= 0 ? '+' : '-'
  return `${sign}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: decimals })}`
}
function clr(v) { return v >= 0 ? 'text-app-green' : 'text-app-red' }

// ── Per-position P&L (mark-to-market) ─────────────────────────────────────────
// Exchange is SHORT the option, so:
//   premiumCollected = what exchange owes user (APR yield remaining)
//   currentBSValue   = current fair value of the option in USD
//   markPnL          = currentBSValue - premiumCollected
//     positive → option now worth more than premium → exchange is losing (liability grew)
//     negative → option now worth less than premium → exchange is winning (time decay)
//   hedgeCost        = delta exposure × spot × 4bps (cost to stay delta-neutral)
//   netPnL           = premiumCollected - hedgeCost - markPnL
function computeActivePnL(pos, spot, btcIV, ethIV) {
  const now      = Date.now()
  const daysLeft = Math.max((new Date(pos.settlementDate) - now) / 86400000, 0)
  const T        = Math.max(daysLeft / 365, 0.0001)
  const type     = pos.type === 'sell_high' ? 'call' : 'put'
  const sigma    = pos.asset === 'ETH' ? ethIV : btcIV

  // Notional in BTC units (used for BS valuation) and USDT (used for APR premium)
  const notionalBTC  = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
  const notionalUSDT = pos.type === 'sell_high' ? pos.amount * spot : pos.amount

  const g = blackScholes(spot, pos.strikePrice, T, 0.03, sigma, type)

  const premiumCollected = notionalUSDT * (pos.apr / 100) * (daysLeft / 365)
  const currentBSValue   = g.price * notionalBTC
  const markPnL          = currentBSValue - premiumCollected
  const hedgeCost        = Math.abs(g.delta) * notionalBTC * spot * HEDGE_FEE
  const netPnL           = premiumCollected - hedgeCost - markPnL

  return { premiumCollected, currentBSValue, markPnL, hedgeCost, netPnL, daysLeft, notionalUSDT, notionalBTC }
}

// ── Settled position P&L ──────────────────────────────────────────────────────
// Expired (not exercised): exchange keeps the full APR premium = pure profit.
// Exercised: exchange must convert at strike (unfavourable). Hedging captures
//   HEDGE_EFF = 90% of the intrinsic move, leaving 10% as slippage loss.
function computeSettledPnL(h) {
  const sp           = h.settledPrice || h.strikePrice
  const notionalUSDT = h.type === 'sell_high' ? h.amount * sp : h.amount
  const premium      = notionalUSDT * (h.apr / 100) * (h.tenor / 365)

  if (h.status === 'expired') {
    return { premium, settlementEffect: 0, net: premium }
  }

  // Intrinsic loss the exchange bears because price moved through the strike
  let exerciseLoss = 0
  if (h.type === 'sell_high') {
    // Call exercised: spot > strike; user gets USDT at strike, exchange lost upside
    exerciseLoss = Math.max(sp - h.strikePrice, 0) * h.amount
  } else {
    // Put exercised: spot < strike; exchange had to buy BTC above market
    const btcBought = h.amount / h.strikePrice
    exerciseLoss    = Math.max(h.strikePrice - sp, 0) * btcBought
  }

  const hedgeGain       = exerciseLoss * HEDGE_EFF
  const settlementEffect = hedgeGain - exerciseLoss       // net: -0.1 × exerciseLoss
  const net              = premium + settlementEffect

  return { premium, settlementEffect, net, exerciseLoss }
}

// ── Scenario P&L at a given price multiple ────────────────────────────────────
function computeScenarioPnL(positions, spot, btcIV, ethIV, mult) {
  const S = spot * mult
  let premium = 0, hedgeCost = 0, bsValue = 0

  for (const pos of positions) {
    const now      = Date.now()
    const daysLeft = Math.max((new Date(pos.settlementDate) - now) / 86400000, 0)
    const T        = Math.max(daysLeft / 365, 0.0001)
    const type     = pos.type === 'sell_high' ? 'call' : 'put'
    const sigma    = pos.asset === 'ETH' ? ethIV : btcIV

    const notionalBTC  = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
    const notionalUSDT = pos.type === 'sell_high' ? pos.amount * spot : pos.amount

    const g    = blackScholes(S, pos.strikePrice, T, 0.03, sigma, type)
    premium   += notionalUSDT * (pos.apr / 100) * (daysLeft / 365)
    bsValue   += g.price * notionalBTC
    hedgeCost += Math.abs(g.delta) * notionalBTC * S * HEDGE_FEE
  }

  const markPnL = bsValue - premium
  return { S, premium, hedgeCost, markPnL, net: premium - hedgeCost - markPnL }
}

// ─────────────────────────────────────────────────────────────────────────────

export default function ExchangePnL() {
  const { positions, history, prices } = useApp()
  const spot  = prices.BTC  || 1
  const btcIV = prices.btcIV || 0.65
  const ethIV = prices.ethIV || 0.75

  // ── Active position P&L rows ───────────────────────────────────────────────
  const activePnL = useMemo(
    () => positions.map(pos => ({ pos, ...computeActivePnL(pos, spot, btcIV, ethIV) })),
    [positions, spot, btcIV, ethIV],
  )

  const activeTotals = useMemo(() => ({
    premium:  activePnL.reduce((s, x) => s + x.premiumCollected, 0),
    hedge:    activePnL.reduce((s, x) => s + x.hedgeCost, 0),
    markPnL:  activePnL.reduce((s, x) => s + x.markPnL, 0),
    net:      activePnL.reduce((s, x) => s + x.netPnL, 0),
  }), [activePnL])

  // ── Settled position P&L rows ──────────────────────────────────────────────
  const settledRows = useMemo(
    () => history.map(h => ({ h, ...computeSettledPnL(h) })),
    [history],
  )

  const settledTotal = useMemo(
    () => settledRows.reduce((s, r) => s + r.net, 0),
    [settledRows],
  )

  // ── Grand total ────────────────────────────────────────────────────────────
  const grandTotal = activeTotals.net + settledTotal

  // ── Volatility edge ────────────────────────────────────────────────────────
  const ivCollected = useMemo(() => {
    if (positions.length === 0) return btcIV
    return positions.reduce((s, p) => s + (p.ivAtEntry ?? btcIV), 0) / positions.length
  }, [positions, btcIV])

  const volEdge = ivCollected - btcIV   // positive → exchange sold IV above realized

  // ── Live P&L chart — P&L at each historical BTC tick ──────────────────────
  // Shows how exchange P&L would shift as BTC moved over the last ~50 ticks.
  // X-axis: BTC price; Y-axis: USD P&L (two lines: gross premium vs net P&L).
  const pnlChart = useMemo(() => {
    if (positions.length === 0 || prices.BTCHistory.length < 2) return []
    const now = Date.now()

    return prices.BTCHistory.slice(-50).map(({ price }) => {
      let gross = 0, net = 0

      for (const pos of positions) {
        const daysLeft = Math.max((new Date(pos.settlementDate) - now) / 86400000, 0)
        const T        = Math.max(daysLeft / 365, 0.0001)
        const type     = pos.type === 'sell_high' ? 'call' : 'put'
        const sigma    = pos.asset === 'ETH' ? ethIV : btcIV

        const notionalBTC  = pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
        const notionalUSDT = pos.type === 'sell_high' ? pos.amount * price : pos.amount

        const g    = blackScholes(price, pos.strikePrice, T, 0.03, sigma, type)
        const prem = notionalUSDT * (pos.apr / 100) * (daysLeft / 365)
        const bsV  = g.price * notionalBTC
        const hc   = Math.abs(g.delta) * notionalBTC * price * HEDGE_FEE

        gross += prem
        net   += prem - hc - (bsV - prem)
      }

      return {
        price: Math.round(price),
        gross: parseFloat(gross.toFixed(2)),
        net:   parseFloat(net.toFixed(2)),
      }
    })
  }, [positions, prices.BTCHistory, btcIV, ethIV])

  // ── Scenario table ─────────────────────────────────────────────────────────
  const scenarios = useMemo(() => [
    { label: '−20%', mult: 0.80 },
    { label: '−10%', mult: 0.90 },
    { label: 'Current', mult: 1.00 },
    { label: '+10%', mult: 1.10 },
    { label: '+20%', mult: 1.20 },
  ].map(s => ({ ...s, ...computeScenarioPnL(positions, spot, btcIV, ethIV, s.mult) })),
  [positions, spot, btcIV, ethIV])

  // ── Underwater positions (edge < 0: currentBSValue > premiumCollected) ────
  const underwaterRows = useMemo(
    () => activePnL.filter(({ markPnL }) => markPnL > 0),
    [activePnL]
  )
  const underwaterTotal = underwaterRows.reduce((s, { markPnL }) => s + markPnL, 0)

  // ── Empty state ────────────────────────────────────────────────────────────
  if (positions.length === 0 && history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <div className="text-sm text-app-muted">No positions yet</div>
        <div className="text-xs text-app-muted">Subscribe to products on the User Dashboard to see Exchange P&L</div>
      </div>
    )
  }

  return (
    <div className="space-y-5">

      {/* ── UNDERWATER ALERT ──────────────────────────────────────────────── */}
      {underwaterRows.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl border border-app-red/40 bg-app-red/8">
          <div className="flex-shrink-0 mt-0.5 w-5 h-5 rounded-full bg-app-red/20 border border-app-red/50 flex items-center justify-center">
            <span className="text-app-red text-[10px] font-bold">!</span>
          </div>
          <div className="flex-1">
            <div className="text-xs font-bold text-app-red mb-1">
              ⚠ {underwaterRows.length} Underwater Position{underwaterRows.length !== 1 ? 's' : ''} Detected
            </div>
            <div className="text-[10px] text-app-muted leading-relaxed">
              {underwaterRows.length} position{underwaterRows.length !== 1 ? 's have' : ' has'} a negative edge —
              the current fair value of the option exceeds the APR yield collected from the user.
              Total underwater exposure: <span className="text-app-red font-semibold font-mono">${underwaterTotal.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>.
              These are likely legacy positions created before the 15% margin spread was applied.
              Check the Options Book tab for per-position details (rows highlighted in red).
            </div>
            <div className="flex gap-2 mt-2 flex-wrap">
              {underwaterRows.map(({ pos, markPnL }) => (
                <span key={pos.id} className="text-[9px] px-1.5 py-0.5 rounded bg-app-red/15 text-app-red border border-app-red/30 font-mono">
                  {pos.asset}-{pos.strikePrice.toLocaleString()} (+${markPnL.toFixed(0)} liability)
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── SECTION 1: Revenue Summary Cards ──────────────────────────────── */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-3">Revenue Summary</h2>
        <div className="grid grid-cols-4 gap-3">
          <div className="card">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Total Premium Collected</div>
            <div className="text-xl font-bold font-mono text-app-text">
              ${activeTotals.premium.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-app-muted mt-1">APR yield outstanding on {positions.length} open positions</div>
          </div>

          <div className="card">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Total Hedging Cost</div>
            <div className="text-xl font-bold font-mono text-app-red">
              −${activeTotals.hedge.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-app-muted mt-1">Delta × Spot × 4bps per position</div>
          </div>

          <div className="card">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Settled Cumulative P&amp;L</div>
            <div className={`text-xl font-bold font-mono ${clr(settledTotal)}`}>
              {fmtUSD(settledTotal, 2)}
            </div>
            <div className="text-[10px] text-app-muted mt-1">From {history.length} settled position{history.length !== 1 ? 's' : ''}</div>
          </div>

          <div className="card border border-app-accent/30 bg-app-accent/5">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Net Exchange P&amp;L</div>
            <div className={`text-2xl font-bold font-mono ${clr(grandTotal)}`}>
              {fmtUSD(grandTotal, 2)}
            </div>
            <div className="text-[10px] text-app-muted mt-1">Open mark-to-market + settled, since inception</div>
          </div>
        </div>
      </div>

      {/* ── SECTION 2 + 4: Per-position table + Live P&L chart ─────────────── */}
      <div className="grid grid-cols-5 gap-4">

        {/* Per-position P&L table */}
        <div className="col-span-3 card">
          <h3 className="text-xs font-semibold text-app-muted mb-3 uppercase tracking-wider">
            Per-Position P&amp;L — Active ({positions.length})
          </h3>
          {positions.length === 0 ? (
            <div className="py-6 text-center text-xs text-app-muted">No active positions</div>
          ) : (
            <div className="overflow-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-app-border">
                    {['Instrument', 'Type', 'APR', 'Premium', 'Hedge Cost', 'Mark P&L', 'Net P&L'].map(h => (
                      <th key={h} className="px-2 py-2 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activePnL.map(({ pos, premiumCollected, markPnL, hedgeCost, netPnL, daysLeft }) => (
                    <tr
                      key={pos.id}
                      className={`border-b border-app-border transition-colors ${
                        netPnL >= 0 ? 'hover:bg-app-green/5' : 'hover:bg-app-red/5'
                      }`}
                    >
                      <td className="px-2 py-2">
                        <div className="text-[10px] font-mono text-app-text">
                          {pos.asset}-{pos.strikePrice.toLocaleString()}
                        </div>
                        <div className="text-[9px] text-app-muted">{daysLeft.toFixed(1)}d left</div>
                      </td>
                      <td className="px-2 py-2">
                        <span className={`badge text-[10px] ${pos.type === 'sell_high' ? 'badge-red' : 'badge-green'}`}>
                          {pos.type === 'sell_high' ? 'CALL' : 'PUT'}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-[10px] font-mono">
                        <span className="text-app-accent">{pos.apr.toFixed(2)}%</span>
                        {pos.fairAPR != null && pos.fairAPR !== pos.apr && (
                          <div className="text-[8px] text-app-muted">
                            fair: {pos.fairAPR.toFixed(2)}%
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-[10px] font-mono text-app-text">
                        ${premiumCollected.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-2 py-2 text-[10px] font-mono text-app-red">
                        −${hedgeCost.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </td>
                      {/* markPnL: positive = exchange losing (option gained), red */}
                      <td className={`px-2 py-2 text-[10px] font-mono ${markPnL >= 0 ? 'text-app-red' : 'text-app-green'}`}>
                        {fmtUSD(markPnL, 2)}
                      </td>
                      <td className={`px-2 py-2 text-[10px] font-bold font-mono ${clr(netPnL)}`}>
                        {fmtUSD(netPnL, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-app-border bg-app-hover/30">
                    <td colSpan={3} className="px-2 py-2 text-[10px] font-semibold text-app-muted uppercase">Total</td>
                    <td className="px-2 py-2 text-[10px] font-bold font-mono text-app-text">
                      ${activeTotals.premium.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-2 py-2 text-[10px] font-bold font-mono text-app-red">
                      −${activeTotals.hedge.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className={`px-2 py-2 text-[10px] font-bold font-mono ${activeTotals.markPnL >= 0 ? 'text-app-red' : 'text-app-green'}`}>
                      {fmtUSD(activeTotals.markPnL, 2)}
                    </td>
                    <td className={`px-2 py-2 text-[10px] font-bold font-mono ${clr(activeTotals.net)}`}>
                      {fmtUSD(activeTotals.net, 2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Live P&L Chart */}
        <div className="col-span-2 card">
          <h3 className="text-xs font-semibold text-app-muted mb-1 uppercase tracking-wider">
            Live Exchange P&amp;L vs BTC Price
          </h3>
          <div className="text-[9px] text-app-muted mb-3">Real-time mark — updates on every price tick</div>
          {pnlChart.length < 3 ? (
            <div className="flex items-center justify-center h-52 text-xs text-app-muted">
              <div className="text-center">
                <div className="w-6 h-6 border-2 border-app-accent border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                Accumulating price data…
              </div>
            </div>
          ) : (
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={pnlChart} margin={{ top: 4, right: 4, bottom: 0, left: 10 }}>
                  <defs>
                    <linearGradient id="pnlGrossGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#3772FF" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#3772FF" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="pnlNetGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#00C087" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#00C087" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222A3D" />
                  <XAxis
                    dataKey="price"
                    tickFormatter={v => `$${(v / 1000).toFixed(0)}k`}
                    tick={{ fontSize: 9, fill: '#8A9BB0' }}
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tickFormatter={v => v >= 0 ? `+$${(v / 1000).toFixed(1)}k` : `-$${(Math.abs(v) / 1000).toFixed(1)}k`}
                    tick={{ fontSize: 9, fill: '#8A9BB0' }}
                    tickLine={false}
                    axisLine={false}
                    width={60}
                  />
                  <Tooltip
                    contentStyle={{ background: '#161B27', border: '1px solid #222A3D', borderRadius: 8, fontSize: 11 }}
                    formatter={(v, name) => [
                      `${v >= 0 ? '+' : ''}$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`,
                      name === 'gross' ? 'Gross Premium' : 'Net P&L',
                    ]}
                    labelFormatter={v => `BTC = $${v.toLocaleString()}`}
                  />
                  <ReferenceLine y={0} stroke="#222A3D" strokeWidth={1} />
                  <ReferenceLine x={Math.round(spot)} stroke="#3772FF" strokeDasharray="4 4" strokeWidth={1} />
                  <Area type="monotone" dataKey="gross" stroke="#3772FF" strokeWidth={1.5} fill="url(#pnlGrossGrad)" dot={false} isAnimationActive={false} />
                  <Area type="monotone" dataKey="net"   stroke="#00C087" strokeWidth={2}   fill="url(#pnlNetGrad)"   dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="flex gap-4 mt-2">
            <div className="flex items-center gap-1.5 text-[10px] text-app-muted">
              <div className="w-4 h-0.5 bg-[#3772FF] rounded" />Gross Premium
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-app-muted">
              <div className="w-4 h-0.5 bg-[#00C087] rounded" />Net P&amp;L
            </div>
          </div>
        </div>
      </div>

      {/* ── SECTION 5 + 6: Vol Edge + Scenario P&L ─────────────────────────── */}
      <div className="grid grid-cols-2 gap-4">

        {/* Volatility Edge */}
        <div className="card">
          <h3 className="text-xs font-semibold text-app-muted mb-4 uppercase tracking-wider">Volatility Edge</h3>
          <div className="grid grid-cols-3 gap-4 mb-4">
            {[
              {
                label: 'IV Collected',
                value: `${(ivCollected * 100).toFixed(1)}%`,
                sub: 'Avg IV charged to users at entry',
                color: 'text-app-accent',
              },
              {
                label: 'Realized Vol',
                value: `${(btcIV * 100).toFixed(1)}%`,
                sub: 'Live BTC realized volatility',
                color: 'text-app-text',
              },
              {
                label: 'Vol Edge',
                value: `${volEdge >= 0 ? '+' : ''}${(volEdge * 100).toFixed(1)}%`,
                sub: volEdge >= 0 ? 'Exchange sold vol rich ✓' : 'Realized > implied — headwind',
                color: volEdge >= 0 ? 'text-app-green' : 'text-app-red',
              },
            ].map(s => (
              <div key={s.label}>
                <div className="text-[10px] text-app-muted uppercase tracking-wider mb-1">{s.label}</div>
                <div className={`text-xl font-bold font-mono ${s.color}`}>{s.value}</div>
                <div className="text-[10px] text-app-muted mt-1">{s.sub}</div>
              </div>
            ))}
          </div>

          {/* Bar gauge */}
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-[10px] text-app-muted mb-1">
                <span>IV Sold to Users</span>
                <span className="font-mono text-app-accent">{(ivCollected * 100).toFixed(1)}%</span>
              </div>
              <div className="h-3 bg-app-border rounded-full overflow-hidden">
                <div className="h-full bg-app-accent rounded-full transition-all" style={{ width: `${Math.min(ivCollected * 100 * 0.55, 100)}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-app-muted mb-1">
                <span>Realized Vol</span>
                <span className={`font-mono ${btcIV <= ivCollected ? 'text-app-green' : 'text-app-red'}`}>{(btcIV * 100).toFixed(1)}%</span>
              </div>
              <div className="h-3 bg-app-border rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${btcIV <= ivCollected ? 'bg-app-green' : 'bg-app-red'}`}
                  style={{ width: `${Math.min(btcIV * 100 * 0.55, 100)}%` }}
                />
              </div>
            </div>
          </div>

          <div className={`mt-4 p-3 rounded-xl text-xs leading-relaxed ${
            volEdge >= 0
              ? 'bg-app-green/5 border border-app-green/20 text-app-green'
              : 'bg-app-red/5 border border-app-red/20 text-app-red'
          }`}>
            {volEdge >= 0
              ? `Exchange is collecting ${(volEdge * 100).toFixed(1)}% more IV than realized. Time decay and vol mean-reversion are working in the exchange's favor — this spread is the primary P&L driver for delta-hedged options desks.`
              : `Realized vol is ${(Math.abs(volEdge) * 100).toFixed(1)}% higher than IV sold. Gamma losses from large price swings may exceed theta income. Consider widening spreads or reducing notional.`
            }
          </div>
        </div>

        {/* Scenario P&L */}
        <div className="card">
          <h3 className="text-xs font-semibold text-app-muted mb-4 uppercase tracking-wider">
            Scenario P&amp;L — BTC Price Shock
          </h3>
          <table className="w-full">
            <thead>
              <tr className="border-b border-app-border">
                {['Scenario', 'BTC Price', 'Premium', 'Hedge Cost', 'Mark P&L', 'Net P&L'].map(h => (
                  <th key={h} className="px-2 py-2 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scenarios.map((s, i) => {
                const isCurrent = s.label === 'Current'
                const labelColor = isCurrent
                  ? 'text-app-accent'
                  : s.label.startsWith('+') ? 'text-app-green' : 'text-app-red'
                return (
                  <tr
                    key={i}
                    className={`border-b border-app-border ${isCurrent ? 'bg-app-accent/5' : 'hover:bg-app-hover/50'}`}
                  >
                    <td className={`px-2 py-2.5 text-xs font-semibold ${labelColor}`}>{s.label}</td>
                    <td className="px-2 py-2.5 text-[10px] font-mono text-app-muted">
                      ${Math.round(s.S).toLocaleString()}
                    </td>
                    <td className="px-2 py-2.5 text-[10px] font-mono text-app-text">
                      ${s.premium.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </td>
                    <td className="px-2 py-2.5 text-[10px] font-mono text-app-red">
                      −${s.hedgeCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </td>
                    <td className={`px-2 py-2.5 text-[10px] font-mono ${s.markPnL >= 0 ? 'text-app-red' : 'text-app-green'}`}>
                      {fmtUSD(s.markPnL, 0)}
                    </td>
                    <td className={`px-2 py-2.5 text-[10px] font-bold font-mono ${clr(s.net)}`}>
                      {fmtUSD(s.net, 0)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="mt-3 text-[10px] text-app-muted leading-relaxed">
            Net P&amp;L = Premium − Hedge Cost − Mark P&amp;L across all open positions.
            Mark P&amp;L positive = option gained value (exchange losing); negative = option lost value (exchange winning).
          </div>
        </div>
      </div>

      {/* ── SECTION 3: Settled Positions P&L ──────────────────────────────── */}
      {settledRows.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-app-muted uppercase tracking-wider">
              Settled Positions P&amp;L
            </h3>
            <div className="flex items-center gap-3">
              <span className="text-[10px] text-app-muted">{settledRows.length} positions settled</span>
              <span className={`text-sm font-bold font-mono ${clr(settledTotal)}`}>
                {fmtUSD(settledTotal, 2)} total
              </span>
            </div>
          </div>

          <div className="overflow-auto">
            <table className="w-full min-w-[700px]">
              <thead>
                <tr className="border-b border-app-border">
                  {['Instrument', 'Type', 'Settled', 'Fix Price', 'Premium', 'Settlement Effect', 'Net P&L', 'Outcome'].map(h => (
                    <th key={h} className="px-3 py-2 text-left text-[10px] font-semibold text-app-muted uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {settledRows.map(({ h, premium, settlementEffect, net }) => (
                  <tr key={h.id} className="border-b border-app-border hover:bg-app-hover/50">
                    <td className="px-3 py-2 text-[10px] font-mono text-app-text">
                      {h.asset}-{h.strikePrice.toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`badge text-[10px] ${h.type === 'sell_high' ? 'badge-red' : 'badge-green'}`}>
                        {h.type === 'sell_high' ? 'CALL' : 'PUT'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[10px] text-app-muted">
                      {new Date(h.settledAt).toLocaleDateString('en-US', {
                        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-2 text-[10px] font-mono text-app-text">
                      ${(h.settledPrice || h.strikePrice).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </td>
                    <td className="px-3 py-2 text-[10px] font-mono text-app-green">
                      +${premium.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className={`px-3 py-2 text-[10px] font-mono ${settlementEffect >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                      {fmtUSD(settlementEffect, 2)}
                    </td>
                    <td className={`px-3 py-2 text-[10px] font-bold font-mono ${clr(net)}`}>
                      {fmtUSD(net, 2)}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`badge text-[10px] ${h.status === 'expired' ? 'badge-green' : 'badge-accent'}`}>
                        {h.status === 'expired' ? 'Expired ✓' : 'Exercised'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-app-border bg-app-hover/30">
                  <td colSpan={4} className="px-3 py-2 text-[10px] font-semibold text-app-muted uppercase">Settled Total</td>
                  <td className="px-3 py-2 text-[10px] font-bold font-mono text-app-green">
                    +${settledRows.reduce((s, r) => s + r.premium, 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </td>
                  <td className={`px-3 py-2 text-[10px] font-bold font-mono ${clr(settledRows.reduce((s, r) => s + r.settlementEffect, 0))}`}>
                    {fmtUSD(settledRows.reduce((s, r) => s + r.settlementEffect, 0), 2)}
                  </td>
                  <td className={`px-3 py-2 text-[10px] font-bold font-mono ${clr(settledTotal)}`}>
                    {fmtUSD(settledTotal, 2)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

    </div>
  )
}
