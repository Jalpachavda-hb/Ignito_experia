import React, { Component, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')))
  } catch {
    return false
  }
}

interface State { hasError: boolean; message: string }

export class PhysicsErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || '3D rendering error' }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return (
        <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 rounded-xl border border-border bg-secondary/40 p-6 text-center">
          <AlertTriangle className="h-8 w-8 text-amber-600" />
          <p className="text-sm font-semibold text-foreground">3D Viewport Unavailable</p>
          <p className="max-w-sm text-xs text-muted-foreground">{this.state.message}</p>
          <Button size="sm" variant="outline" onClick={() => this.setState({ hasError: false, message: '' })}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Retry 3D View
          </Button>
        </div>
      )
    }
    return this.props.children
  }
}

/** Interactive 2D/SVG scientific fallback when WebGL is disabled or toggled off. */
export function FallbackPhysicsSVG({ title, visual, readings }: { title: string; visual: Record<string, any>; readings: Record<string, number> }) {
  const t = visual?.type || 'generic'
  return (
    <div className="flex h-full min-h-[300px] w-full flex-col items-center justify-center rounded-xl border border-border bg-card p-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">2D Scientific Schematic — {title}</div>
      <svg viewBox="0 0 420 220" className="h-52 w-full max-w-lg rounded-lg border border-border bg-secondary/40">
        <defs>
          <pattern id="physGrid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.8" />
          </pattern>
        </defs>
        <rect width="420" height="220" fill="url(#physGrid)" />
        {t === 'pendulum' && (
          <g>
            <line x1="160" y1="25" x2="260" y2="25" stroke="#334155" strokeWidth="4" />
            <line x1="210" y1="25" x2={210 + Math.sin(visual.angleRad || 0) * 140} y2={25 + Math.cos(visual.angleRad || 0) * 140} stroke="#be2126" strokeWidth="2.5" />
            <circle cx={210 + Math.sin(visual.angleRad || 0) * 140} cy={25 + Math.cos(visual.angleRad || 0) * 140} r="14" fill="#d97706" stroke="#92400e" strokeWidth="2" />
          </g>
        )}
        {t === 'projectile' && (
          <g>
            <line x1="24" y1="190" x2="396" y2="190" stroke="#475569" strokeWidth="2" />
            <circle cx={30 + Math.min(350, (visual.x || 0) * (340 / Math.max(visual.range || 30, 1)))} cy={190 - Math.min(160, (visual.y || 0) * (150 / Math.max(visual.maxHeight || 15, 1)))} r="7" fill="#be2126" />
          </g>
        )}
        {(t === 'wave' || t === 'standing_wave' || t === 'beats' || t === 'oscilloscope') && (
          <path
            d={Array.from({ length: 80 }, (_, i) => {
              const x = 20 + (i / 79) * 380
              const ph = visual.phase || 0
              const y = 110 - Math.sin((i / 79) * Math.PI * (visual.n || 3) + (t === 'standing_wave' ? 0 : ph)) * (t === 'standing_wave' ? Math.cos(ph) : 1) * 55
              return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
            }).join(' ')}
            fill="none" stroke="#be2126" strokeWidth="3"
          />
        )}
        {!['pendulum', 'projectile', 'wave', 'standing_wave', 'beats', 'oscilloscope'].includes(t) && (
          <g>
            <rect x="110" y="65" width="200" height="90" rx="12" fill="#fef2f2" stroke="#be2126" strokeWidth="2" />
            <text x="210" y="105" textAnchor="middle" fill="#991b1b" fontSize="13" fontWeight="700">{t.replace(/_/g, ' ').toUpperCase()}</text>
            <text x="210" y="128" textAnchor="middle" fill="#475569" fontSize="11">Live physics engine active</text>
          </g>
        )}
      </svg>
      <div className="mt-3 flex flex-wrap justify-center gap-3 text-[11px] text-muted-foreground">
        {Object.entries(readings).slice(0, 4).map(([k, v]) => (
          <span key={k} className="rounded-md bg-secondary px-2 py-1 font-mono text-foreground">
            {k}: {Number.isFinite(v) ? v.toFixed(3) : '0'}
          </span>
        ))}
      </div>
    </div>
  )
}
