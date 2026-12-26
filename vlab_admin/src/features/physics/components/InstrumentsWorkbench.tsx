import React, { useState } from 'react'
import { Gauge, RotateCcw } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { PhysicsInstrument } from '../types'

/** Interactive virtual measurement instrument bench with live precision, range, and calibration controls. */
export function InstrumentsWorkbench({ instruments }: { instruments: PhysicsInstrument[] }) {
  const [selected, setSelected] = useState<string>(instruments[0]?.id || 'vernier-calipers')
  const [rawValue, setRawValue] = useState<number>(25)
  const [calOffset, setCalOffset] = useState<number>(0)

  const inst = instruments.find((i) => i.id === selected) || instruments[0]
  if (!inst) return null

  const min = inst.minRange
  const max = inst.maxRange
  const clamped = Math.max(min, Math.min(max, rawValue))
  const adjusted = clamped + calOffset
  const quantized = inst.resolution > 0 ? Math.round(adjusted / inst.resolution) * inst.resolution : adjusted
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="grid max-h-[640px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:col-span-5">
        {instruments.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSelected(item.id)
              setRawValue((item.minRange + item.maxRange) / 2)
              setCalOffset(0)
            }}
            className={`rounded-xl border p-3 text-left transition cursor-pointer ${
              selected === item.id ? 'border-primary bg-primary/5 shadow-2xs' : 'border-border bg-card hover:border-primary/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-foreground">{item.name}</span>
              <Badge variant="outline" className="border-border text-[10px]">{item.unit}</Badge>
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{item.description}</p>
          </button>
        ))}
      </div>

      <Card className="space-y-5 border-border bg-card p-6 lg:col-span-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <Gauge className="h-4 w-4" /> Virtual Instrument Workbench
            </div>
            <h3 className="mt-1 text-xl font-bold text-foreground">{inst.name}</h3>
            <p className="text-xs text-muted-foreground">{inst.description}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setCalOffset(0)}>
            <RotateCcw className="mr-1 h-3.5 w-3.5" /> Zero Calibrate
          </Button>
        </div>

        {/* Live Digital & Analog Readout */}
        <div className="rounded-2xl border border-border bg-slate-900 p-6 text-white">
          <div className="flex items-baseline justify-between">
            <span className="text-xs uppercase tracking-wider text-slate-400">Calibrated Reading</span>
            <span className="font-mono text-xs text-rose-300">±{inst.uncertainty} {inst.unit}</span>
          </div>
          <div className="mt-2 font-mono text-4xl font-bold tracking-tight text-emerald-400">
            {quantized.toFixed(inst.precisionDigits)} <span className="text-xl text-slate-300">{inst.unit}</span>
          </div>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400">
            <span>{min} {inst.unit}</span>
            <span>{((min + max) / 2).toFixed(1)} {inst.unit}</span>
            <span>{max} {inst.unit}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-foreground">
              <span>Measured Quantity Input</span>
              <span className="font-mono text-primary">{clamped.toFixed(inst.precisionDigits)} {inst.unit}</span>
            </div>
            <input type="range" min={min} max={max} step={inst.resolution || 0.01} value={clamped} onChange={(e) => setRawValue(Number(e.target.value))} className="w-full accent-primary" />
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-foreground">
              <span>Zero Calibration Offset</span>
              <span className="font-mono text-amber-600 dark:text-amber-400">{calOffset.toFixed(inst.precisionDigits)} {inst.unit}</span>
            </div>
            <input type="range" min={-inst.resolution * 20} max={inst.resolution * 20} step={inst.resolution || 0.01} value={calOffset} onChange={(e) => setCalOffset(Number(e.target.value))} className="w-full accent-amber-600" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-secondary/60 p-3"><div className="text-[10px] text-muted-foreground">Range</div><div className="font-mono text-xs font-bold text-foreground">{min} to {max} {inst.unit}</div></div>
          <div className="rounded-lg border border-border bg-secondary/60 p-3"><div className="text-[10px] text-muted-foreground">Resolution</div><div className="font-mono text-xs font-bold text-foreground">{inst.resolution} {inst.unit}</div></div>
          <div className="rounded-lg border border-border bg-secondary/60 p-3"><div className="text-[10px] text-muted-foreground">Uncertainty</div><div className="font-mono text-xs font-bold text-foreground">±{inst.uncertainty} {inst.unit}</div></div>
          <div className="rounded-lg border border-border bg-secondary/60 p-3"><div className="text-[10px] text-muted-foreground">Alt Units</div><div className="font-mono text-xs font-bold text-foreground">{inst.secondaryUnits?.join(', ') || 'SI'}</div></div>
        </div>
      </Card>
    </div>
  )
}
