// Normal CDF via Abramowitz & Stegun approximation
function normCDF(x) {
  const a1 = 0.254829592
  const a2 = -0.284496736
  const a3 = 1.421413741
  const a4 = -1.453152027
  const a5 = 1.061405429
  const p = 0.3275911
  const sign = x < 0 ? -1 : 1
  const absX = Math.abs(x) / Math.sqrt(2)
  const t = 1 / (1 + p * absX)
  const poly = ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t
  const y = 1 - poly * Math.exp(-absX * absX)
  return 0.5 * (1 + sign * y)
}

// Normal PDF
function normPDF(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)
}

/**
 * Black-Scholes option pricing + Greeks
 * @param {number} S  - spot price
 * @param {number} K  - strike price
 * @param {number} T  - time to expiry in YEARS
 * @param {number} r  - risk-free rate (e.g. 0.03)
 * @param {number} sigma - implied vol (e.g. 0.65)
 * @param {'call'|'put'} type
 * @returns {{ price, delta, gamma, theta, vega, d1, d2 }}
 */
export function blackScholes(S, K, T, r, sigma, type) {
  if (T <= 0 || S <= 0 || K <= 0 || sigma <= 0) {
    const intrinsic =
      type === 'call' ? Math.max(0, S - K) : Math.max(0, K - S)
    return {
      price: intrinsic,
      delta: type === 'call' ? (S >= K ? 1 : 0) : (S <= K ? -1 : 0),
      gamma: 0,
      theta: 0,
      vega: 0,
      d1: 0,
      d2: 0,
    }
  }

  const sqrtT = Math.sqrt(T)
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT)
  const d2 = d1 - sigma * sqrtT
  const discountK = K * Math.exp(-r * T)

  let price, delta
  if (type === 'call') {
    price = S * normCDF(d1) - discountK * normCDF(d2)
    delta = normCDF(d1)
  } else {
    price = discountK * normCDF(-d2) - S * normCDF(-d1)
    delta = normCDF(d1) - 1
  }

  const gamma = normPDF(d1) / (S * sigma * sqrtT)
  // Theta in $ per calendar day
  const thetaCall =
    (-(S * normPDF(d1) * sigma) / (2 * sqrtT) - r * discountK * normCDF(d2)) / 365
  const thetaPut =
    (-(S * normPDF(d1) * sigma) / (2 * sqrtT) + r * discountK * normCDF(-d2)) / 365
  const theta = type === 'call' ? thetaCall : thetaPut

  // Vega per 1% move in IV
  const vega = S * normPDF(d1) * sqrtT * 0.01

  return { price, delta, gamma, theta, vega, d1, d2 }
}

/**
 * Calculate annualised APR from BS premium
 * For sell_high (covered call): APR = callPremium/S * 365/tenor_days
 * For buy_low (cash-secured put): APR = putPremium/K * 365/tenor_days
 */
export function calculateAPR(S, K, tenorDays, type, sigma = 0.65, r = 0.03) {
  if (S <= 0 || K <= 0 || tenorDays <= 0) return 0
  const T = tenorDays / 365
  const { price } = blackScholes(S, K, T, r, sigma, type === 'sell_high' ? 'call' : 'put')
  const base = type === 'sell_high' ? S : K
  return Math.max((price / base) * (365 / tenorDays) * 100, 0.1)
}

/**
 * Greeks for a position (sign-adjusted for exchange short position)
 */
export function positionGreeks(S, position, sigma) {
  const now = Date.now()
  const expiry = new Date(position.settlementDate).getTime()
  const T = Math.max((expiry - now) / (365 * 24 * 3600 * 1000), 0)
  const optionType = position.type === 'sell_high' ? 'call' : 'put'
  sigma = sigma ?? (position.asset === 'ETH' ? 0.75 : 0.65)

  const greeks = blackScholes(S, position.strikePrice, T, 0.03, sigma, optionType)

  // Exchange is SHORT the option (user deposited, exchange sold)
  const notional = position.type === 'sell_high'
    ? position.amount          // BTC amount
    : position.amount / position.strikePrice  // convert USDT notional to BTC

  return {
    delta: -greeks.delta * notional,
    gamma: -greeks.gamma * notional,
    theta: -greeks.theta * notional,
    vega: -greeks.vega * notional,
    price: greeks.price,
    d1: greeks.d1,
    d2: greeks.d2,
  }
}
