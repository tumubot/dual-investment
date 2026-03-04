import { useEffect, useRef, useCallback } from 'react'
import { useApp } from '../context/AppContext'

const WS_URL = 'wss://www.deribit.com/ws/api/v2'
const TARGET_MONEYNESS = [0.80, 0.90, 0.95, 1.00, 1.05, 1.10, 1.20]
const MAX_EXPIRIES = 3
const TICKER_FLUSH_MS = 500

function findNearestInstruments(instruments, spot, moneynessList, expiryTs, optionType) {
  const expInsts = instruments.filter(
    i => i.expiration_timestamp === expiryTs && i.option_type === optionType
  )
  const seen = new Set()
  return moneynessList.map(m => {
    const target = spot * m
    let best = null, minDiff = Infinity
    for (const inst of expInsts) {
      const diff = Math.abs(inst.strike - target)
      if (diff < minDiff && !seen.has(inst.instrument_name)) {
        minDiff = diff
        best = inst
      }
    }
    if (best) seen.add(best.instrument_name)
    return best
  }).filter(Boolean)
}

export function useDeribitWebSocket() {
  const {
    updateDeribitIV,
    updateDeribitConnected,
    updateDeribitTickers,
    setDeribitInstruments,
    prices,
  } = useApp()

  const wsRef = useRef(null)
  const reconnectRef = useRef(null)
  const mountedRef = useRef(true)
  const instrumentsRef = useRef({ BTC: [], ETH: [] })
  const pricesRef = useRef(prices)
  const subscribedRef = useRef(false)

  // Ticker batching
  const pendingTickersRef = useRef({})
  const flushTimerRef = useRef(null)

  pricesRef.current = prices

  const flushTickers = useCallback(() => {
    flushTimerRef.current = null
    const pending = pendingTickersRef.current
    if (Object.keys(pending).length > 0) {
      updateDeribitTickers(pending)
      pendingTickersRef.current = {}
    }
  }, [updateDeribitTickers])

  const queueTicker = useCallback((instrumentName, data) => {
    pendingTickersRef.current[instrumentName] = data
    if (!flushTimerRef.current) {
      flushTimerRef.current = setTimeout(flushTickers, TICKER_FLUSH_MS)
    }
  }, [flushTickers])

  const subscribeToOptions = useCallback((ws) => {
    if (subscribedRef.current) return
    const spot = pricesRef.current.BTC
    if (spot === 0) return

    const btcInstruments = instrumentsRef.current.BTC
    if (!btcInstruments.length) return

    subscribedRef.current = true
    const now = Date.now()

    // Find nearest MAX_EXPIRIES future expiries
    const expiries = [...new Set(
      btcInstruments
        .filter(i => i.expiration_timestamp > now)
        .map(i => i.expiration_timestamp)
    )].sort((a, b) => a - b).slice(0, MAX_EXPIRIES)

    const channels = []
    for (const expiryTs of expiries) {
      for (const type of ['call', 'put']) {
        const insts = findNearestInstruments(btcInstruments, spot, TARGET_MONEYNESS, expiryTs, type)
        for (const inst of insts) {
          channels.push(`ticker.${inst.instrument_name}.100ms`)
        }
      }
    }

    if (channels.length > 0 && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        jsonrpc: '2.0',
        method: 'public/subscribe',
        id: 3,
        params: { channels },
      }))
    }
  }, [])

  const connect = useCallback(() => {
    if (!mountedRef.current) return
    subscribedRef.current = false
    instrumentsRef.current = { BTC: [], ETH: [] }
    pendingTickersRef.current = {}
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }

    try {
      const ws = new WebSocket(WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        if (!mountedRef.current) return
        updateDeribitConnected(true)

        // 1. Subscribe to volatility index
        ws.send(JSON.stringify({
          jsonrpc: '2.0',
          method: 'public/subscribe',
          id: 1,
          params: { channels: ['deribit_volatility_index.btc_usd', 'deribit_volatility_index.eth_usd'] },
        }))

        // 2. Get BTC instruments
        ws.send(JSON.stringify({
          jsonrpc: '2.0',
          method: 'public/get_instruments',
          id: 100,
          params: { currency: 'BTC', kind: 'option', expired: false },
        }))

        // 3. Get ETH instruments (for ETH Greeks matching)
        ws.send(JSON.stringify({
          jsonrpc: '2.0',
          method: 'public/get_instruments',
          id: 101,
          params: { currency: 'ETH', kind: 'option', expired: false },
        }))
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)

          // Push notifications (subscriptions)
          if (msg.method === 'subscription') {
            const { channel, data } = msg.params

            if (channel.startsWith('deribit_volatility_index')) {
              // data.volatility is in % (e.g. 63.85), convert to decimal
              const currency = channel.includes('.btc') ? 'BTC' : 'ETH'
              updateDeribitIV(currency, data.volatility / 100)
              return
            }

            if (channel.startsWith('ticker.')) {
              // "ticker.BTC-28MAR25-96000-C.100ms" → "BTC-28MAR25-96000-C"
              const parts = channel.split('.')
              const instrumentName = parts.slice(1, parts.length - 1).join('.')
              queueTicker(instrumentName, data)
              return
            }
          }

          // RPC response: BTC instruments
          if (msg.id === 100 && Array.isArray(msg.result)) {
            instrumentsRef.current.BTC = msg.result
            setDeribitInstruments({ BTC: msg.result, ETH: instrumentsRef.current.ETH })

            // Subscribe to option tickers (retry if spot not ready yet)
            const trySubscribe = () => {
              if (!mountedRef.current || !wsRef.current) return
              if (pricesRef.current.BTC === 0) {
                setTimeout(trySubscribe, 1000)
                return
              }
              subscribeToOptions(wsRef.current)
            }
            trySubscribe()
          }

          // RPC response: ETH instruments
          if (msg.id === 101 && Array.isArray(msg.result)) {
            instrumentsRef.current.ETH = msg.result
            setDeribitInstruments({ BTC: instrumentsRef.current.BTC, ETH: msg.result })
          }
        } catch { /* ignore parse errors */ }
      }

      ws.onclose = () => {
        updateDeribitConnected(false)
        clearTimeout(flushTimerRef.current)
        flushTimerRef.current = null
        if (mountedRef.current) {
          reconnectRef.current = setTimeout(connect, 5000)
        }
      }

      ws.onerror = () => ws.close()
    } catch {
      reconnectRef.current = setTimeout(connect, 5000)
    }
  }, [updateDeribitIV, updateDeribitConnected, updateDeribitTickers, setDeribitInstruments, subscribeToOptions, queueTicker])

  useEffect(() => {
    mountedRef.current = true
    connect()
    return () => {
      mountedRef.current = false
      clearTimeout(reconnectRef.current)
      clearTimeout(flushTimerRef.current)
      if (wsRef.current) {
        wsRef.current.onclose = null
        wsRef.current.close()
      }
    }
  }, [connect])
}
