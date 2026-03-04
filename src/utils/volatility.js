/**
 * Compute annualized realized volatility from a rolling window of price ticks.
 *
 * Algorithm:
 *   1. Take up to last 100 ticks from history (each tick: { time: ms, price: number })
 *   2. Compute log returns: r_i = ln(p_i / p_{i-1})
 *   3. Compute sample standard deviation of returns
 *   4. Derive tick frequency from actual timestamps
 *   5. Annualize: vol = stdDev × sqrt(ticksPerYear)
 *
 * @param {Array<{time: number, price: number}>} history
 * @returns {number|null} annualized vol, e.g. 0.65 = 65%, or null if insufficient data
 */
export function computeRealizedVol(history) {
  if (!history || history.length < 6) return null

  const h = history.slice(-100)

  // Log returns
  const returns = []
  for (let i = 1; i < h.length; i++) {
    const prev = h[i - 1].price
    const curr = h[i].price
    if (prev > 0 && curr > 0) {
      returns.push(Math.log(curr / prev))
    }
  }

  if (returns.length < 5) return null

  // Sample standard deviation
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length
  const variance =
    returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length - 1)
  const stdDev = Math.sqrt(variance)

  if (!isFinite(stdDev) || stdDev < 1e-12) return null

  // Annualization factor: based on actual average tick interval
  const spanMs = h[h.length - 1].time - h[0].time
  if (spanMs <= 0) return null

  const avgTickMs = spanMs / returns.length
  const ticksPerYear = (365 * 24 * 3600 * 1000) / avgTickMs

  const vol = stdDev * Math.sqrt(ticksPerYear)

  if (!isFinite(vol) || vol <= 0) return null

  // Clamp: 5% floor (near-zero crypto vol impossible), 600% ceiling
  return Math.min(Math.max(vol, 0.05), 6.0)
}

/**
 * Apply exponential moving average to smooth a noisy IV series.
 * alpha = 0.25: responsive but not jumpy (~4-tick half-life)
 */
export function smoothIV(rawIV, prevIV, alpha = 0.25) {
  if (rawIV == null) return prevIV
  return alpha * rawIV + (1 - alpha) * prevIV
}
