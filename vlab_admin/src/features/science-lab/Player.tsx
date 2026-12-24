/** Loads one experiment's code on demand and mounts it inside the shared simulation provider. */
import { Component, lazy, Suspense, useMemo, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { SimProvider } from './engine/core'
import { findDefinition, LOADERS } from './registry'
import { canPreview, useSimSettings } from './Catalog'

class LoadBoundary extends Component<{ children: ReactNode; onBack: () => void }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: Error) { return { error: e.message } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className='flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-sm text-slate-600'>
        <p className='font-medium text-slate-900'>This experiment could not be started.</p>
        <p className='text-xs'>{this.state.error}</p>
        <div className='flex gap-2'>
          <button type='button' className='rounded-md border px-3 py-1.5 text-xs hover:border-teal-500' onClick={() => window.location.reload()}>Reload</button>
          <button type='button' className='rounded-md border px-3 py-1.5 text-xs hover:border-teal-500' onClick={this.props.onBack}>Back to experiments</button>
        </div>
      </div>
    )
  }
}

const Loading = () => <div className='flex h-full items-center justify-center gap-2 text-sm text-slate-500'><Loader2 className='h-5 w-5 animate-spin text-teal-600' />Loading experiment…</div>

export default function SciencePlayer({ simId, onBack, mode }: { simId: string; onBack: () => void; mode?: string }) {
  const def = findDefinition(simId)
  const Sim = useMemo(() => (LOADERS[simId] ? lazy(LOADERS[simId]) : null), [simId])
  const { settings } = useSimSettings()
  const role = useAuthStore((s) => s.auth.user?.role)
  if (!def || !Sim) return <div className='p-8 text-sm text-slate-600'>Unknown experiment “{simId}”. <button type='button' className='text-teal-700 underline' onClick={onBack}>Back to experiments</button></div>
  if (!settings) return <Loading />
  const inactive = settings[simId]?.isActive === false
  if (inactive && !canPreview(role)) return <div className='p-8 text-sm text-slate-600'>This experiment is not available at the moment. <button type='button' className='text-teal-700 underline' onClick={onBack}>Back to experiments</button></div>
  const shown = settings[simId]?.description ? { ...def, summary: settings[simId]!.description! } : def
  return (
    <LoadBoundary onBack={onBack}>
      <SimProvider key={simId} def={shown} onBack={onBack} preview={inactive}>
        <Suspense fallback={<Loading />}><Sim initialMode={mode} /></Suspense>
      </SimProvider>
    </LoadBoundary>
  )
}
