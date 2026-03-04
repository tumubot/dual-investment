import { calculateAPR } from './blackScholes'

const RISK_FREE     = 0.05   // risk-free rate (consistent with OptionsBook)
export const MARGIN_SPREAD = 15    // % margin the exchange keeps (Fair APR × (1 - 15%) = Offered APR)

// Strike multipliers — closer to spot = higher APR (more aggressive)
const SELL_HIGH_MULTIPLIERS = [1.02, 1.05, 1.10, 1.15]
const BUY_LOW_MULTIPLIERS   = [0.98, 0.95, 0.90, 0.85]
const TENORS = [3, 7, 14, 30]

function roundToSignificant(n, asset) {
  if (asset === 'BTC') return Math.round(n / 100) * 100
  if (asset === 'ETH') return Math.round(n / 10) * 10
  return Math.round(n)
}

function settlementTs(tenorDays) {
  return new Date(Date.now() + tenorDays * 24 * 3600 * 1000).toISOString()
}

/**
 * Generate the full product catalog.
 * Every product has:
 *   apr          = offeredAPR = clamp(fairAPR × (1 - marginSpread/100), minAPR, maxAPR)
 *   fairAPR      = full Black-Scholes APR at market IV + optional strike skew
 *   marginSpread = % exchange keeps
 *
 * exchangeSettings: { marginSpread, strikeSkew, minAPR, maxAPR }
 */
export function generateProducts(
  btcPrice,
  ethPrice,
  customProducts = [],
  btcIV = 0.65,
  ethIV = 0.75,
  exchangeSettings = {},
) {
  const {
    marginSpread = MARGIN_SPREAD,
    strikeSkew   = 0.5,
    minAPR       = 5,
    maxAPR       = 200,
  } = exchangeSettings

  const products = []
  const spotMap = { BTC: btcPrice, ETH: ethPrice || 0 }
  const ivMap   = { BTC: btcIV,   ETH: ethIV }
  const maxCapBTC  = { BTC: 10,     ETH: 50 }
  const maxCapUSDT = { BTC: 500000, ETH: 100000 }

  for (const [asset, spot] of Object.entries(spotMap)) {
    if (spot <= 0) continue
    const baseIV = ivMap[asset]

    // Sell High products (Covered Calls)
    for (const mult of SELL_HIGH_MULTIPLIERS) {
      for (const tenor of TENORS) {
        const strike = roundToSignificant(spot * mult, asset)
        // Apply strike skew: OTM → slightly higher IV
        const skewAdj = (strikeSkew / 100) * Math.abs(mult - 1) * 100
        const iv      = Math.max(baseIV + skewAdj, 0.01)
        const fairAPR = calculateAPR(spot, strike, tenor, 'sell_high', iv, RISK_FREE)
        const apr     = Math.min(Math.max(fairAPR * (1 - marginSpread / 100), minAPR / 10), maxAPR)
        products.push({
          id: `sh_${asset}_${mult}_${tenor}`,
          type: 'sell_high',
          asset,
          strikePrice: strike,
          apr,
          fairAPR,
          marginSpread,
          tenor,
          settlementDate: settlementTs(tenor),
          maxCapacity: maxCapBTC[asset],
          currentCapacity: 0,
          isCustom: false,
          iv,
          strikeMultiplier: mult,
        })
      }
    }

    // Buy Low products (Cash-Secured Puts)
    for (const mult of BUY_LOW_MULTIPLIERS) {
      for (const tenor of TENORS) {
        const strike  = roundToSignificant(spot * mult, asset)
        const skewAdj = (strikeSkew / 100) * Math.abs(mult - 1) * 100
        const iv      = Math.max(baseIV + skewAdj, 0.01)
        const fairAPR = calculateAPR(spot, strike, tenor, 'buy_low', iv, RISK_FREE)
        const apr     = Math.min(Math.max(fairAPR * (1 - marginSpread / 100), minAPR / 10), maxAPR)
        products.push({
          id: `bl_${asset}_${mult}_${tenor}`,
          type: 'buy_low',
          asset,
          strikePrice: strike,
          apr,
          fairAPR,
          marginSpread,
          tenor,
          settlementDate: settlementTs(tenor),
          maxCapacity: maxCapUSDT[asset],
          currentCapacity: 0,
          isCustom: false,
          iv,
          strikeMultiplier: mult,
        })
      }
    }
  }

  // Append custom exchange-created products
  for (const cp of customProducts) {
    products.push({ ...cp, isCustom: true })
  }

  return products
}

/**
 * Calculate projected payout for a position at a given current price.
 * Uses pos.apr (offeredAPR) — this is what the user actually receives.
 */
export function projectedPayout(position, currentPrice) {
  const { type, amount, strikePrice, apr, tenor } = position
  const fullInterest = (apr / 100) * (tenor / 365)

  if (type === 'sell_high') {
    if (currentPrice >= strikePrice) {
      return { amount: amount * strikePrice * (1 + fullInterest), asset: 'USDT', status: 'exercised' }
    } else {
      return { amount: amount * (1 + fullInterest), asset: 'BTC', status: 'expired' }
    }
  } else {
    if (currentPrice <= strikePrice) {
      return { amount: (amount / strikePrice) * (1 + fullInterest), asset: 'BTC', status: 'exercised' }
    } else {
      return { amount: amount * (1 + fullInterest), asset: 'USDT', status: 'expired' }
    }
  }
}
