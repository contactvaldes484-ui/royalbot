import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import useStore from '../../store/useStore'
import { settingsAPI } from '../../lib/api'
import RoyalbotBotBuilder from '../../components/deriv/blockly-builder/RoyalbotBotBuilder'

export default function DashboardBotBuilder() {
  const { user, platformSettings, fetchPlatformSettings } = useStore() as any
  const isOwner = String(user?.email || '').toLowerCase().trim() === 'valdeslando15@gmail.com'
  const isAdmin = isOwner || user?.role === 'admin' || user?.role === 'super_admin'

  const [checking, setChecking] = useState(true)
  const [enabled, setEnabled] = useState<boolean>(platformSettings?.derivBotBuilderEnabled !== false)

  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const { data } = await settingsAPI.get()
        if (active && data?.settings) {
          setEnabled(data.settings.derivBotBuilderEnabled !== false)
        }
        fetchPlatformSettings?.().catch(() => {})
      } catch (_) {
        if (active) setEnabled(platformSettings?.derivBotBuilderEnabled !== false)
      } finally {
        if (active) setChecking(false)
      }
    }
    check()
    return () => { active = false }
  }, [])

  // Si l'administrateur désactive le Bot Builder, la page disparaît totalement pour les utilisateurs normaux
  if (!isAdmin && checking) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
      </div>
    )
  }

  if (!isAdmin && (!enabled || platformSettings?.derivBotBuilderEnabled === false)) {
    return <Navigate to="/dashboard/deriv" replace />
  }

  return (
    <div className="space-y-3">
      <RoyalbotBotBuilder />
    </div>
  )
}
