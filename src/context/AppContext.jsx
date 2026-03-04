import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react'
import { generateProducts, projectedPayout } from '../utils/products'
import { computeRealizedVol, smoothIV } from '../utils/volatility'

const AppContext = createContext(null)
export const useApp = () => useContext(AppContext)

const INITIAL_WALLET = { usdt: 1_000_000, btc: 100 }
const DEFAULT_BTC_IV = 0.65
const DEFAULT_ETH_IV = 0.75

const LS_KEYS = {
  wallet: 'di_wallet',
  positions: 'di_positions',
  history: 'di_history',
  customProducts: 'di_custom_products',
  exchangeSettings: 'di_exchange_settings',
}

const DEFAULT_EXCHANGE_SETTINGS = {
  marginSpread: 15,   // % margin the exchange keeps
  strikeSkew: 0.5,    // % IV skew per 1% OTM distance
  minAPR: 5,          // % floor
  maxAPR: 200,        // % cap
}

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export function AppProvider({ children }) {
  // Persisted state
  const [wallet, setWallet] = useState(() => load(LS_KEYS.wallet, INITIAL_WALLET))
  const [positions, setPositions] = useState(() => load(LS_KEYS.positions, []))
  const [history, setHistory] = useState(() => load(LS_KEYS.history, []))
  const [customProducts, setCustomProducts] = useState(() => load(LS_KEYS.customProducts, []))
  const [exchangeSettings, setExchangeSettings] = useState(
    () => load(LS_KEYS.exchangeSettings, DEFAULT_EXCHANGE_SETTINGS)
  )

  // Live price + IV state (not persisted)
  const [prices, setPrices] = useState({
    BTC: 0,
    ETH: 0,
    BTCChange: 0,
    ETHChange: 0,
    BTCHistory: [],
    ETHHistory: [],
    BTCPrev: 0,
    ETHPrev: 0,

    // --- Realized volatility (Binance, rolling window) ---
    btcRealizedIV: DEFAULT_BTC_IV,
    ethRealizedIV: DEFAULT_ETH_IV,
    btcIVReady: false,
    ethIVReady: false,

    // --- Deribit volatility index ---
    btcDeribitIV: null,   // decimal, e.g. 0.638
    ethDeribitIV: null,

    // --- Effective IV (Deribit preferred, Binance fallback) ---
    btcIV: DEFAULT_BTC_IV,
    ethIV: DEFAULT_ETH_IV,
    btcIVSource: 'binance',  // 'deribit' | 'binance'
    ethIVSource: 'binance',

    // --- Rolling IV history for chart ---
    // { time, btcIV, ethIV, btcRealizedIV, btcDeribitIV }
    ivHistory: [],

    // --- Connection status ---
    binanceConnected: false,
    deribitConnected: false,

    // --- Deribit market data ---
    deribitOptionTickers: {},           // instrument_name → ticker data
    deribitInstruments: { BTC: [], ETH: [] },
  })

  // Persist wallet/positions/history on change
  useEffect(() => save(LS_KEYS.wallet, wallet), [wallet])
  useEffect(() => save(LS_KEYS.positions, positions), [positions])
  useEffect(() => save(LS_KEYS.history, history), [history])
  useEffect(() => save(LS_KEYS.customProducts, customProducts), [customProducts])
  useEffect(() => save(LS_KEYS.exchangeSettings, exchangeSettings), [exchangeSettings])

  const updateExchangeSettings = useCallback((patch) => {
    setExchangeSettings(prev => ({ ...prev, ...patch }))
  }, [])

  // ----- Binance price updates -----

  const setBinanceConnected = useCallback((connected) => {
    setPrices(prev => ({ ...prev, binanceConnected: connected }))
  }, [])

  const updateBTCPrice = useCallback((price, change) => {
    setPrices(prev => {
      const newHistory = [...prev.BTCHistory.slice(-199), { time: Date.now(), price }]

      // Compute realized vol from rolling tick window
      const rawIV = computeRealizedVol(newHistory)
      const btcRealizedIV = rawIV
        ? smoothIV(rawIV, prev.btcRealizedIV)
        : prev.btcRealizedIV
      const btcIVReady = prev.btcIVReady || (rawIV != null && newHistory.length >= 20)

      // Effective IV: prefer Deribit when connected
      const useDeribit = prev.deribitConnected && prev.btcDeribitIV != null
      const btcIV = useDeribit ? prev.btcDeribitIV : btcRealizedIV
      const btcIVSource = useDeribit ? 'deribit' : 'binance'

      // Append to ivHistory when IV is ready
      const ivEntry = btcIVReady ? {
        time: Date.now(),
        btcIV: +(btcIV * 100).toFixed(2),
        ethIV: +(prev.ethIV * 100).toFixed(2),
        btcRealizedIV: +(btcRealizedIV * 100).toFixed(2),
        btcDeribitIV: prev.btcDeribitIV != null
          ? +(prev.btcDeribitIV * 100).toFixed(2)
          : null,
      } : null

      const ivHistory = ivEntry
        ? [...prev.ivHistory.slice(-499), ivEntry]
        : prev.ivHistory

      return {
        ...prev,
        BTCPrev: prev.BTC,
        BTC: price,
        BTCChange: change,
        BTCHistory: newHistory,
        btcRealizedIV,
        btcIVReady,
        btcIV,
        btcIVSource,
        ivHistory,
        binanceConnected: true,
      }
    })
  }, [])

  const updateETHPrice = useCallback((price, change) => {
    setPrices(prev => {
      const newHistory = [...prev.ETHHistory.slice(-199), { time: Date.now(), price }]

      const rawIV = computeRealizedVol(newHistory)
      const ethRealizedIV = rawIV
        ? smoothIV(rawIV, prev.ethRealizedIV)
        : prev.ethRealizedIV
      const ethIVReady = prev.ethIVReady || (rawIV != null && newHistory.length >= 20)

      const useDeribit = prev.deribitConnected && prev.ethDeribitIV != null
      const ethIV = useDeribit ? prev.ethDeribitIV : ethRealizedIV
      const ethIVSource = useDeribit ? 'deribit' : 'binance'

      return {
        ...prev,
        ETHPrev: prev.ETH,
        ETH: price,
        ETHChange: change,
        ETHHistory: newHistory,
        ethRealizedIV,
        ethIVReady,
        ethIV,
        ethIVSource,
      }
    })
  }, [])

  // ----- Deribit data updates -----

  // Called when Deribit volatility index updates
  // ivDecimal: e.g. 0.638 (63.8%)
  const updateDeribitIV = useCallback((currency, ivDecimal) => {
    setPrices(prev => {
      if (currency === 'BTC') {
        return {
          ...prev,
          btcDeribitIV: ivDecimal,
          btcIV: ivDecimal,        // Deribit is authoritative when connected
          btcIVSource: 'deribit',
          btcIVReady: true,        // Deribit IV means we're immediately ready
        }
      } else {
        return {
          ...prev,
          ethDeribitIV: ivDecimal,
          ethIV: ivDecimal,
          ethIVSource: 'deribit',
          ethIVReady: true,
        }
      }
    })
  }, [])

  const updateDeribitConnected = useCallback((connected) => {
    setPrices(prev => {
      if (!connected) {
        // Deribit disconnected — fall back to realized vol
        return {
          ...prev,
          deribitConnected: false,
          btcDeribitIV: null,
          ethDeribitIV: null,
          btcIV: prev.btcRealizedIV,
          ethIV: prev.ethRealizedIV,
          btcIVSource: 'binance',
          ethIVSource: 'binance',
        }
      }
      return { ...prev, deribitConnected: true }
    })
  }, [])

  // Batch update multiple tickers at once (called every 500ms from hook)
  const updateDeribitTickers = useCallback((tickerMap) => {
    setPrices(prev => ({
      ...prev,
      deribitOptionTickers: { ...prev.deribitOptionTickers, ...tickerMap },
    }))
  }, [])

  const setDeribitInstruments = useCallback((instruments) => {
    setPrices(prev => ({ ...prev, deribitInstruments: instruments }))
  }, [])

  // ----- Settlement engine -----
  const settleOneRef = useRef(null)

  const settlePosition = useCallback((position, currentPrice) => {
    const payout = projectedPayout(position, currentPrice)
    const outcome = payout.status

    setWallet(prev => {
      const key = payout.asset.toLowerCase()
      return { ...prev, [key]: prev[key] + payout.amount }
    })

    const settled = {
      ...position,
      status: outcome,
      settledAt: new Date().toISOString(),
      settledPrice: currentPrice,
      creditAsset: payout.asset,
      creditAmount: payout.amount,
    }

    setHistory(prev => [settled, ...prev])
    setPositions(prev => prev.filter(p => p.id !== position.id))
  }, [])

  settleOneRef.current = settlePosition

  const pricesRef = useRef(prices)
  pricesRef.current = prices

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now()
      const btcPrice = pricesRef.current.BTC
      if (btcPrice === 0) return

      setPositions(prev => {
        const toSettle = prev.filter(
          p => p.status === 'active' && new Date(p.settlementDate).getTime() <= now
        )
        if (toSettle.length === 0) return prev
        toSettle.forEach(p => settleOneRef.current(p, btcPrice))
        return prev.filter(p => !toSettle.some(s => s.id === p.id))
      })
    }, 5000)
    return () => clearInterval(interval)
  }, [])

  // ----- Subscribe -----
  const subscribe = useCallback((product, amount) => {
    const tenorMs = product.tenor * 24 * 3600 * 1000
    const settlementDate = new Date(Date.now() + tenorMs).toISOString()

    const position = {
      id: `pos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: product.type,
      asset: product.asset,
      amount,
      strikePrice: product.strikePrice,
      settlementDate,
      apr: product.apr,                                    // offered APR (with margin applied)
      fairAPR: product.fairAPR ?? product.apr,             // full BS fair APR
      marginSpread: product.marginSpread ?? 0,             // % margin
      tenor: product.tenor,
      status: 'active',
      createdAt: new Date().toISOString(),
      entryPrice: pricesRef.current.BTC,
      ivAtEntry: pricesRef.current.btcIV,
      ivSourceAtEntry: pricesRef.current.btcIVSource,
    }

    if (product.type === 'sell_high') {
      setWallet(prev => ({ ...prev, btc: prev.btc - amount }))
    } else {
      setWallet(prev => ({ ...prev, usdt: prev.usdt - amount }))
    }

    setPositions(prev => [...prev, position])
    return position
  }, [])

  // ----- Create exchange product -----
  const createProduct = useCallback((productData) => {
    const product = {
      ...productData,
      id: `custom_${Date.now()}`,
      createdAt: new Date().toISOString(),
      currentCapacity: 0,
      isCustom: true,
    }
    setCustomProducts(prev => [...prev, product])
    return product
  }, [])

  // ----- Reset wallet -----
  const resetWallet = useCallback(() => {
    setWallet(INITIAL_WALLET)
    setPositions([])
    setHistory([])
    setCustomProducts([])
    setExchangeSettings(DEFAULT_EXCHANGE_SETTINGS)
  }, [])

  // ----- Generated products — repriced on every IV, price, or settings tick -----
  const products = useMemo(() => {
    if (prices.BTC === 0) return []
    return generateProducts(
      prices.BTC,
      prices.ETH,
      customProducts,
      prices.btcIV,
      prices.ethIV,
      exchangeSettings,
    )
  }, [prices.BTC, prices.ETH, prices.btcIV, prices.ethIV, customProducts, exchangeSettings])

  const value = {
    wallet,
    prices,
    positions,
    history,
    products,
    customProducts,
    exchangeSettings,
    updateExchangeSettings,
    updateBTCPrice,
    updateETHPrice,
    updateDeribitIV,
    updateDeribitConnected,
    updateDeribitTickers,
    setDeribitInstruments,
    setBinanceConnected,
    subscribe,
    settlePosition,
    createProduct,
    resetWallet,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
