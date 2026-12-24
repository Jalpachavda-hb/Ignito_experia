import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Clock, Loader2, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useLabSessionStore } from '@/stores/labSessionStore'
import { useLabTokenStore } from '@/stores/labTokenStore'
import { useAuthStore } from '@/stores/auth-store'

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

/**
 * Displays the active timed session clock & End Lab button inside browser simulation labs
 * (Physics & Chemistry), wired to the exact same start/stop token-billing API as container labs.
 */
export function SimulationSessionBar({ labLabel }: { labLabel: string }) {
  const navigate = useNavigate()
  const { auth } = useAuthStore()
  const { activeSession, loadActiveSession, stopLab } = useLabSessionStore()
  const { fetchStudentLabTokens } = useLabTokenStore()
  const [stopping, setStopping] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') return { sessionId: '', labId: '' }
    const sp = new URLSearchParams(window.location.search)
    return {
      sessionId: sp.get('sessionId') || '',
      labId: sp.get('labId') || '',
    }
  }, [])

  useEffect(() => {
    const uid = auth.user?.userId || auth.user?.email
    if (uid && !activeSession) {
      loadActiveSession(String(uid)).catch(() => {})
    }
  }, [auth.user?.userId, auth.user?.email, activeSession, loadActiveSession])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const sessionId = urlParams.sessionId || activeSession?.sessionId || (activeSession as any)?.SessionId || ''
  const expiresAtRaw = activeSession?.expiresAt || (activeSession as any)?.ExpiresAt || (activeSession as any)?.TokenExpiryAt
  const remainingSeconds = expiresAtRaw
    ? Math.max(0, Math.floor((new Date(expiresAtRaw).getTime() - nowMs) / 1000))
    : null

  const handleStop = async () => {
    if (!sessionId) {
      navigate({ to: '/student/my-labs' })
      return
    }
    setStopping(true)
    try {
      await stopLab(sessionId)
      await fetchStudentLabTokens().catch(() => {})
      toast.success('Lab session ended and token usage updated.')
      navigate({ to: '/student/my-labs' })
    } catch {
      toast.error('Failed to end lab session. Please try again.')
    } finally {
      setStopping(false)
    }
  }

  if (!sessionId) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 text-xs shadow-2xs">
      <div className="flex items-center gap-2.5">
        <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
          <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Live Session
        </Badge>
        <span className="font-semibold text-foreground">{labLabel}</span>
        {remainingSeconds !== null && (
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-mono font-semibold text-foreground">
            <Clock className="h-3.5 w-3.5 text-primary" />
            {formatClock(remainingSeconds)} remaining
          </span>
        )}
      </div>
      <Button
        size="sm"
        variant="destructive"
        onClick={handleStop}
        disabled={stopping}
        className="h-7 gap-1.5 px-3 text-xs font-semibold"
      >
        {stopping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3 w-3 fill-current" />}
        {stopping ? 'Ending...' : 'End Lab & Save Time'}
      </Button>
    </div>
  )
}
