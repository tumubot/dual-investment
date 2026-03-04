import React, { useState } from 'react'
import { AppProvider } from './context/AppContext'
import { usePriceWebSocket } from './hooks/usePriceWebSocket'
import { useDeribitWebSocket } from './hooks/useDeribitWebSocket'
import Sidebar from './components/Sidebar'
import UserDashboard from './components/user/UserDashboard'
import ExchangeDashboard from './components/exchange/ExchangeDashboard'

function AppInner() {
  const [activeView, setActiveView] = useState('user')
  usePriceWebSocket()
  useDeribitWebSocket()

  return (
    <div className="flex h-screen bg-app-bg text-app-text overflow-hidden">
      <Sidebar activeView={activeView} setActiveView={setActiveView} />
      <main className="flex-1 overflow-auto min-w-0">
        {activeView === 'user' ? <UserDashboard /> : <ExchangeDashboard />}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <AppInner />
    </AppProvider>
  )
}
