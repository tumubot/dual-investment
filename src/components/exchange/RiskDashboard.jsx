import React, { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { blackScholes } from '../../utils/blackScholes'

const MAX_BTC  = 100
const MAX_USDT = 1_000_000
const R        = 0.05
const STRESS_PCTS = [-20, -10, -5, -2, 0, 2, 5, 10, 20]

// ─── helpers ───────────────────────────────────────────────────────────────

function posT(pos) {
  return Math.max((new Date(pos.settlementDate) - Date.now()) / (365 * 86400 * 1000), 0.0001)
}
function posDaysLeft(pos) {
  return Math.max((new Date(pos.settlementDate) - Date.now()) / 86400000, 0.01)
}
function posNotional(pos) {
  return pos.type === 'sell_high' ? pos.amount : pos.amount / pos.strikePrice
}
function posNotionalUSDT(pos, spot) {
  return pos.type === 'sell_high' ? pos.amount * spot : pos.amount
}

function computeMetrics(pos, spot, btcIV, ethIV) {
  const T        = posT(pos)
  const days     = posDaysLeft(pos)
  const sigma    = pos.asset === 'ETH' ? ethIV : btcIV
  const optType  = pos.type === 'sell_high' ? 'call' : 'put'
  const notional = posNotional(pos)
  const notlUSDT = posNotionalUSDT(pos, spot)
  const g        = blackScholes(spot, pos.strikePrice, T, R, sigma, optType)

  const deribitPremium = g.price * notional
  const userPayout     = notlUSDT * (pos.apr / 100) * (days / 365)
  const edge           = deribitPremium - userPayout
  // Exchange is SHORT — delta sign-flipped
  const delta          = -g.delta * notional
  const exercised      = pos.type === 'sell_high'
    ? spot >= pos.strikePrice
    : spot <= pos.strikePrice

  return { T, days, sigma, optType, notional, notlUSDT, g, deribitPremium, userPayout, edge, delta, exercised }
}

function fmt$(n, dec = 0) {
  return '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })
}

// ─── Collateral utilization bar ────────────────────────────────────────────

function UtilBar({ label, value, max, unit, decimals = 0 }) {
  const pct       = Math.min((value / max) * 100, 100)
  const barColor  = pct > 80 ? 'bg-app-red' : pct > 50 ? 'bg-app-accent' : 'bg-app-green'
  const textColor = pct > 80 ? 'text-app-red' : pct > 50 ? 'text-app-accent' : 'text-app-green'

  return (
    <div className="card flex-1 min-w-0">
      <div className="flex justify-between items-center mb-2">
        <span className="text-[10px] text-app-muted uppercase tracking-wider font-semibold">{label}</span>
        <span className={`text-xs font-bold font-mono ${textColor}`}>{pct.toFixed(1)}%</span>
      </div>
      <div className={`text-lg font-bold font-mono ${textColor} mb-1`}>
        {value.toLocaleString('en-US', { maximumFractionDigits: decimals })}{' '}
        <span className="text-xs font-normal text-app-muted">{unit}</span>
      </div>
      <div className="h-1.5 bg-app-border rounded-full overflow-hidden mb-1">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="text-[10px] text-app-muted">of {max.toLocaleString()} {unit} capacity</div>
    </div>
  )
}

// ─── Per-position exposure card ─────────────────────────────────────────────

function PositionCard({ pos, m, spot }) {
  const isSH     = pos.type === 'sell_high'
  const interest = pos.apr / 100 * pos.tenor / 365
  const edgeColor = m.edge >= 0 ? 'text-app-green' : 'text-app-red'
  const edgePct   = m.deribitPremium > 0 ? (m.edge / m.deribitPremium * 100) : 0

  // Scenario: Exercised
  const exLabel    = isSH
    ? `BTC ≥ ${fmt$(pos.strikePrice)} → user gets USDT`
    : `BTC ≤ ${fmt$(pos.strikePrice)} → user gets BTC`
  const exReceives = isSH
    ? `${fmt$(pos.amount * pos.strikePrice * (1 + interest), 0)} USDT`
    : `${(pos.amount / pos.strikePrice * (1 + interest)).toFixed(5)} BTC`
  const exNote     = isSH
    ? 'Exchange converts BTC collateral → USDT at strike'
    : 'Exchange buys BTC at market using USDT collateral'

  // Scenario: Not Exercised
  const notExLabel    = isSH
    ? `BTC < ${fmt$(pos.strikePrice)} → user gets BTC`
    : `BTC > ${fmt$(pos.strikePrice)} → user gets USDT`
  const notExReceives = isSH
    ? `${(pos.amount * (1 + interest)).toFixed(5)} BTC`
    : `${fmt$(pos.amount * (1 + interest), 0)} USDT`
  const notExNote     = isSH
    ? 'Exchange returns BTC collateral + BTC interest'
    : 'Exchange returns USDT collateral + USDT interest'

  return (
    <div className={`card border ${m.edge < 0 ? 'border-app-red/40 bg-app-red/5' : 'border-app-border'}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`badge text-[10px] ${isSH ? 'badge-red' : 'badge-green'}`}>
            {isSH ? 'SELL HIGH' : 'BUY LOW'}
          </span>
          <span className="text-xs text-app-muted font-mono">
            {pos.asset} · Strike {fmt$(pos.strikePrice)}
          </span>
          <span className="text-[10px] text-app-muted">{m.days.toFixed(1)}d left</span>
          {m.exercised && <span className="badge badge-accent text-[9px]">ITM</span>}
          {m.edge < 0  && <span className="badge badge-red text-[9px]">UNDERWATER</span>}
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-[10px] text-app-muted">Net Edge</div>
          <div className={`text-sm font-bold font-mono ${edgeColor}`}>
            {m.edge >= 0 ? '+' : '-'}{fmt$(Math.abs(m.edge), 2)}
          </div>
        </div>
      </div>

      {/* Metrics row */}
      <div className="grid grid-cols-4 gap-2 mb-3 p-2.5 bg-app-bg rounded-lg text-center">
        <div>
          <div className="text-[9px] text-app-muted uppercase tracking-wide mb-0.5">Collateral</div>
          <div className="text-xs font-bold font-mono text-app-text">
            {isSH ? `${pos.amount.toFixed(4)} BTC` : fmt$(pos.amount)}
          </div>
          <div className="text-[9px] text-app-muted">
            {isSH ? fmt$(pos.amount * spot) : 'USDT'}
          </div>
        </div>
        <div>
          <div className="text-[9px] text-app-muted uppercase tracking-wide mb-0.5">Deribit Premium</div>
          <div className="text-xs font-bold font-mono text-app-accent">+{fmt$(m.deribitPremium, 2)}</div>
          <div className="text-[9px] text-app-muted">received</div>
        </div>
        <div>
          <div className="text-[9px] text-app-muted uppercase tracking-wide mb-0.5">User Payout</div>
          <div className="text-xs font-bold font-mono text-app-red">-{fmt$(m.userPayout, 2)}</div>
          <div className="text-[9px] text-app-muted">owed</div>
        </div>
        <div>
          <div className="text-[9px] text-app-muted uppercase tracking-wide mb-0.5">Edge</div>
          <div className={`text-xs font-bold font-mono ${edgeColor}`}>
            {m.edge >= 0 ? '+' : ''}{fmt$(m.edge, 2)}
          </div>
          <div className={`text-[9px] ${edgeColor}`}>{edgePct.toFixed(1)}% margin</div>
        </div>
      </div>

      {/* Two scenario cards */}
      <div className="grid grid-cols-2 gap-2">
        <div className={`rounded-lg p-2.5 border ${
          m.exercised
            ? 'border-app-accent/40 bg-app-accent/5'
            : 'border-app-border/40 bg-app-bg'
        }`}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-semibold uppercase tracking-wider text-app-muted">Exercised</span>
            {m.exercised && <span className="text-[8px] text-app-accent font-bold">● NOW</span>}
          </div>
          <div className="text-[10px] text-app-text font-medium mb-1">{exLabel}</div>
          <div className="text-[9px] text-app-accent">User gets: {exReceives}</div>
          <div className="text-[9px] text-app-muted mt-0.5">{exNote}</div>
        </div>

        <div className={`rounded-lg p-2.5 border ${
          !m.exercised
            ? 'border-app-green/30 bg-app-green/5'
            : 'border-app-border/40 bg-app-bg'
        }`}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-semibold uppercase tracking-wider text-app-muted">Not Exercised</span>
            {!m.exercised && <span className="text-[8px] text-app-green font-bold">● NOW</span>}
          </div>
          <div className="text-[10px] text-app-text font-medium mb-1">{notExLabel}</div>
          <div className="text-[9px] text-app-green">User gets: {notExReceives}</div>
          <div className="text-[9px] text-app-muted mt-0.5">{notExNote}</div>
        </div>
      </div>
    </div>
  )
}

// ─── Main component ─────────────────────────────────────────────────────────

export default function RiskDashboard() {
  const { positions, prices } = useApp()
  const spot   = prices.BTC || 1
  const btcIV  = prices.btcIV
  const ethIV  = prices.ethIV
  const active = useMemo(() => positions.filter(p => p.status === 'active'), [positions])

  // Precompute all position metrics
  const allM = useMemo(
    () => active.map(pos => ({ pos, ...computeMetrics(pos, spot, btcIV, ethIV) })),
    [active, spot, btcIV, ethIV],
  )

  // Portfolio totals
  const totals = useMemo(() => {
    let btcCol = 0, usdtCol = 0
    let shPremium = 0, blPremium = 0
    let shPayout  = 0, blPayout  = 0
    let totalDelta = 0
    let shCount = 0, blCount = 0

    for (const { pos, deribitPremium, userPayout, delta } of allM) {
      if (pos.type === 'sell_high') {
        btcCol += pos.amount; shPremium += deribitPremium; shPayout += userPayout; shCount++
      } else {
        usdtCol += pos.amount; blPremium += deribitPremium; blPayout += userPayout; blCount++
      }
      totalDelta += delta
    }

    const totalPremium = shPremium + blPremium
    const totalPayout  = shPayout  + blPayout
    const totalEdge    = totalPremium - totalPayout

    return {
      btcCol, usdtCol,
      shCount, blCount,
      shPremium, blPremium, shPayout, blPayout,
      shEdge: shPremium - shPayout,
      blEdge: blPremium - blPayout,
      totalPremium, totalPayout, totalEdge,
      totalDelta,
    }
  }, [allM])

  // 95% 1-day VAR: 1.645σ × portfolio size
  const var95 = useMemo(() => {
    const dailyVol     = btcIV / Math.sqrt(252)
    const portfolioUSD = totals.btcCol * spot + totals.usdtCol
    return 1.645 * dailyVol * portfolioUSD
  }, [btcIV, spot, totals.btcCol, totals.usdtCol])

  const hedgeCost = Math.abs(totals.totalDelta) * spot * 0.0004

  // Stress test rows: exchange MTM PnL at each spot shock
  const stressRows = useMemo(() =>
    STRESS_PCTS.map(pct => {
      const sPrice = spot * (1 + pct / 100)
      let mtm = 0, exercisedCount = 0

      for (const { pos, T, sigma, optType, notional, g } of allM) {
        const gS = blackScholes(sPrice, pos.strikePrice, T, R, sigma, optType)
        // Exchange SHORT: gains when option value falls
        mtm += (g.price - gS.price) * notional
        const exd = pos.type === 'sell_high' ? sPrice >= pos.strikePrice : sPrice <= pos.strikePrice
        if (exd) exercisedCount++
      }

      return { pct, sPrice, exercisedCount, mtm, net: totals.totalEdge + mtm }
    }),
    [allM, spot, totals.totalEdge],
  )

  if (active.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-center">
        <div>
          <div className="text-app-muted text-sm font-medium">No active positions</div>
          <div className="text-app-muted text-xs mt-1 max-w-xs">
            Subscribe to products in the User Dashboard to see VAR and risk metrics here.
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">

      {/* ── Section 1: Exposure & Risk Metrics ── */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-3">Exposure &amp; Risk Metrics</h2>
        <div className="flex gap-3">
          <UtilBar
            label="BTC Collateral"
            value={totals.btcCol}
            max={MAX_BTC}
            unit="BTC"
            decimals={4}
          />
          <UtilBar
            label="USDT Collateral"
            value={totals.usdtCol}
            max={MAX_USDT}
            unit="USDT"
          />

          {/* 95% VAR card */}
          <div className="card flex-1 min-w-0">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">95% 1-Day VAR</div>
            <div className="text-xl font-bold font-mono text-app-red mb-1">-{fmt$(var95)}</div>
            <div className="text-[10px] text-app-muted">1.645σ × portfolio size</div>
            <div className="text-[10px] text-app-muted mt-0.5">
              IV {(btcIV * 100).toFixed(1)}% ann · daily σ {(btcIV / Math.sqrt(252) * 100).toFixed(2)}%
            </div>
          </div>

          {/* Delta Hedge card */}
          <div className="card flex-1 min-w-0">
            <div className="text-[10px] text-app-muted uppercase tracking-wider mb-2">Delta Hedge Required</div>
            <div className={`text-xl font-bold font-mono mb-1 ${
              Math.abs(totals.totalDelta) < 0.01 ? 'text-app-green' : 'text-app-accent'
            }`}>
              {totals.totalDelta >= 0 ? '+' : ''}{totals.totalDelta.toFixed(4)} BTC
            </div>
            <div className="text-[10px] text-app-muted">Hedge cost ≈ {fmt$(hedgeCost, 0)}</div>
            <div className="text-[10px] text-app-muted mt-0.5">
              {Math.abs(totals.totalDelta) < 0.01
                ? '✓ Near delta-neutral'
                : `Short ${Math.abs(totals.totalDelta).toFixed(4)} BTC futures`}
            </div>
          </div>
        </div>
      </div>

      {/* ── Section 2: Portfolio VAR Summary ── */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-3">Portfolio VAR Summary</h2>
        <div className="card overflow-hidden p-0">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] text-app-muted uppercase tracking-wider border-b border-app-border">
                <th className="text-left py-2.5 px-4">Metric</th>
                <th className="text-right py-2.5 px-4">Sell High (BTC)</th>
                <th className="text-right py-2.5 px-4">Buy Low (USDT)</th>
                <th className="text-right py-2.5 px-4">Portfolio Total</th>
              </tr>
            </thead>
            <tbody>
              {[
                {
                  label: 'Open Positions',
                  sh: totals.shCount,
                  bl: totals.blCount,
                  total: active.length,
                  cls: () => 'text-app-text',
                },
                {
                  label: 'Collateral (USD equiv.)',
                  sh: fmt$(totals.btcCol * spot),
                  bl: fmt$(totals.usdtCol),
                  total: fmt$(totals.btcCol * spot + totals.usdtCol),
                  cls: () => 'text-app-text',
                },
                {
                  label: 'Deribit Premium Received',
                  sh: `+${fmt$(totals.shPremium, 2)}`,
                  bl: `+${fmt$(totals.blPremium, 2)}`,
                  total: `+${fmt$(totals.totalPremium, 2)}`,
                  cls: () => 'text-app-accent',
                },
                {
                  label: 'User Payout Owed',
                  sh: `-${fmt$(totals.shPayout, 2)}`,
                  bl: `-${fmt$(totals.blPayout, 2)}`,
                  total: `-${fmt$(totals.totalPayout, 2)}`,
                  cls: () => 'text-app-red',
                },
              ].map(row => (
                <tr key={row.label} className="border-b border-app-border/30 hover:bg-app-hover/20">
                  <td className="py-2.5 px-4 text-app-muted">{row.label}</td>
                  <td className={`py-2.5 px-4 text-right font-mono ${row.cls()}`}>{row.sh}</td>
                  <td className={`py-2.5 px-4 text-right font-mono ${row.cls()}`}>{row.bl}</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${row.cls()}`}>{row.total}</td>
                </tr>
              ))}
              {/* Net Edge — final row */}
              <tr className="bg-app-bg">
                <td className="py-3 px-4 font-semibold text-app-text">Net Edge</td>
                <td className={`py-3 px-4 text-right font-mono font-bold ${totals.shEdge >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                  {totals.shEdge >= 0 ? '+' : '-'}{fmt$(Math.abs(totals.shEdge), 2)}
                </td>
                <td className={`py-3 px-4 text-right font-mono font-bold ${totals.blEdge >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                  {totals.blEdge >= 0 ? '+' : '-'}{fmt$(Math.abs(totals.blEdge), 2)}
                </td>
                <td className={`py-3 px-4 text-right font-mono font-bold text-base ${totals.totalEdge >= 0 ? 'text-app-green' : 'text-app-red'}`}>
                  {totals.totalEdge >= 0 ? '+' : '-'}{fmt$(Math.abs(totals.totalEdge), 2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Section 3: Per-Position Exposure Cards ── */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-3">
          Per-Position Exposure
          <span className="ml-2 text-app-muted font-normal text-xs">({active.length} positions)</span>
        </h2>
        <div className="space-y-3">
          {allM.map(({ pos, ...m }) => (
            <PositionCard key={pos.id} pos={pos} m={m} spot={spot} />
          ))}
        </div>
      </div>

      {/* ── Section 4: Spot Movement Stress Test ── */}
      <div>
        <h2 className="text-sm font-semibold text-app-text mb-1">Spot Movement Stress Test</h2>
        <p className="text-[10px] text-app-muted mb-3">
          Exchange mark-to-market PnL if BTC price moves instantly. Positive MTM = exchange option book gains value.
          Net = locked edge + MTM change.
        </p>
        <div className="card overflow-hidden p-0">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] text-app-muted uppercase tracking-wider border-b border-app-border">
                <th className="text-left py-2.5 px-4">BTC Move</th>
                <th className="text-right py-2.5 px-3">Price</th>
                <th className="text-right py-2.5 px-3">Exercised</th>
                <th className="text-right py-2.5 px-3">Option MTM PnL</th>
                <th className="text-right py-2.5 px-4">Net PnL</th>
              </tr>
            </thead>
            <tbody>
              {stressRows.map(row => {
                const isCurrent = row.pct === 0
                const mtmPos    = row.mtm >= 0
                const netPos    = row.net >= 0
                return (
                  <tr
                    key={row.pct}
                    className={`border-b border-app-border/30 ${isCurrent ? 'bg-app-accent/5' : 'hover:bg-app-hover/10'}`}
                  >
                    <td className={`py-2.5 px-4 font-mono font-semibold ${
                      isCurrent    ? 'text-app-accent'
                      : row.pct > 0 ? 'text-app-green'
                      : 'text-app-red'
                    }`}>
                      {row.pct > 0 ? '+' : ''}{row.pct}%
                      {isCurrent && <span className="text-[9px] text-app-muted ml-1.5 font-normal">current</span>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-app-muted">
                      {fmt$(row.sPrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-app-text">
                      {row.exercisedCount} / {active.length}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono ${mtmPos ? 'text-app-green' : 'text-app-red'}`}>
                      {mtmPos ? '+' : '-'}{fmt$(Math.abs(row.mtm), 0)}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-mono font-bold ${netPos ? 'text-app-green' : 'text-app-red'}`}>
                      {netPos ? '+' : '-'}{fmt$(Math.abs(row.net), 0)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  )
}
