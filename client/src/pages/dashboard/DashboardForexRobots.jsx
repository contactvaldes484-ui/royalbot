import React from 'react'
import { TrendingUp } from 'lucide-react'
import ForexMt4Mt5Section from '../../components/ForexMt4Mt5Section'

export default function DashboardForexRobots() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <TrendingUp className="h-6 w-6 text-cyan-400" />
          Robots Forex M5 (MT4 / MT5 MetaApi)
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Connectez votre compte broker MT4 ou MT5 via MetaApi Cloud Bridge et lancez nos 4 robots scalping M5 vérifiés (≥ 80% de réussite).
        </p>
      </div>

      <ForexMt4Mt5Section />
    </div>
  )
}
