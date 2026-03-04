import { useEffect, useRef, useCallback } from 'react'
import { useApp } from '../context/AppContext'

export function usePriceWebSocket() {
  const { updateBTCPrice, updateETHPrice, setBinanceConnected } = useApp()
  const wsRef = useRef(null)
  const reconnectRef = useRef(null)
  const mountedRef = useRef(true)

  const connect = useCallback(() => {
    if (!mountedRef.current) return

    try {
      const ws = new WebSocket(
        'wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/ethusdt@ticker'
      )
      wsRef.current = ws

      ws.onopen = () => {
        if (mountedRef.current) setBinanceConnected(true)
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          const data = msg.data
          if (!data) return

          if (data.s === 'BTCUSDT') {
            updateBTCPrice(parseFloat(data.c), parseFloat(data.P))
          } else if (data.s === 'ETHUSDT') {
            updateETHPrice(parseFloat(data.c), parseFloat(data.P))
          }
        } catch {}
      }

      ws.onclose = () => {
        if (mountedRef.current) {
          setBinanceConnected(false)
          reconnectRef.current = setTimeout(connect, 3000)
        }
      }

      ws.onerror = () => {
        ws.close()
      }
    } catch {
      reconnectRef.current = setTimeout(connect, 5000)
    }
  }, [updateBTCPrice, updateETHPrice, setBinanceConnected])

  useEffect(() => {
    mountedRef.current = true
    connect()
    return () => {
      mountedRef.current = false
      clearTimeout(reconnectRef.current)
      if (wsRef.current) {
        wsRef.current.onclose = null
        wsRef.current.close()
      }
    }
  }, [connect])
}
