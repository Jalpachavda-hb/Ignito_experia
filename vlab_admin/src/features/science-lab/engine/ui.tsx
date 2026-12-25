/** Control and readout widgets shared by every experiment panel (one visual language for both labs). */
import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { fmt, type ParamSpec } from './core'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export function Section({ title, children, defaultOpen = true, right }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className='border-b border-slate-200 last:border-b-0'>
      <button type='button' onClick={() => setOpen(!open)} className='flex w-full items-center gap-2 px-4 py-2.5 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase hover:text-slate-800'>
        <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', !open && '-rotate-90')} />
        <span className='flex-1'>{title}</span>
        {right}
      </button>
      {open && <div className='space-y-3 px-4 pb-4'>{children}</div>}
    </section>
  )
}

export function Slider({ spec, value, onChange, disabled, label }: { spec: ParamSpec; value: number; onChange: (v: number) => void; disabled?: boolean; label?: string }) {
  const id = `p-${spec.key}`
  return (
    <div className={cx('space-y-1', disabled && 'opacity-50')}>
      <div className='flex items-baseline justify-between gap-2 text-xs'>
        <label htmlFor={id} className='font-medium text-slate-700'>{label ?? spec.label}</label>
        <span className='flex items-baseline gap-1'>
          <input
            type='number' value={Number(value.toFixed(6))} min={spec.min} max={spec.max} step={spec.step} disabled={disabled}
            onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(spec.max, Math.max(spec.min, v))) }}
            className='w-20 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none'
            aria-label={`${spec.label} value`}
          />
          <span className='w-10 text-[11px] text-slate-500'>{spec.unit}</span>
        </span>
      </div>
      <input id={id} type='range' min={spec.min} max={spec.max} step={spec.step} value={value} disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))} className='w-full accent-teal-600' />
    </div>
  )
}

/** A slider without a ParamSpec (for experiment-specific controls). */
export function Range({ label, value, min, max, step, unit = '', onChange, disabled }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void; disabled?: boolean }) {
  return <Slider spec={{ key: label.replace(/\W+/g, '-'), label, unit, default: value, min, max, step }} value={value} onChange={onChange} disabled={disabled} />
}

export function Select<T extends string>({ label, value, options, onChange }: { label?: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className='block space-y-1 text-xs'>
      {label && <span className='font-medium text-slate-700'>{label}</span>}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className='w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none'>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className='space-y-1'>
      {label && <div className='text-xs font-medium text-slate-700'>{label}</div>}
      <div role='radiogroup' className='flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1'>
        {options.map((o) => (
          <button key={o.value} type='button' role='radio' aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={cx('flex-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors', value === o.value ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900')}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className='flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-slate-700'>
      <span>{label}</span>
      <button type='button' role='switch' aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-teal-600' : 'bg-slate-300')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </label>
  )
}

export function Btn({ children, onClick, tone = 'default', disabled, className }: { children: ReactNode; onClick: () => void; tone?: 'default' | 'primary' | 'danger'; disabled?: boolean; className?: string }) {
  return (
    <button type='button' onClick={onClick} disabled={disabled}
      className={cx('inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        tone === 'primary' && 'bg-teal-600 text-white hover:bg-teal-700',
        tone === 'danger' && 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50',
        tone === 'default' && 'border border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-700', className)}>
      {children}
    </button>
  )
}

/** A label/value readout row. */
export function Readout({ label, value, unit, digits = 3, hint, strong }: { label: ReactNode; value: number | string | null | undefined; unit?: string; digits?: number; hint?: string; strong?: boolean }) {
  return (
    <div className='flex items-baseline justify-between gap-3 text-xs' title={hint}>
      <span className='text-slate-600'>{label}</span>
      <span className={cx('text-right font-mono tabular-nums', strong ? 'font-semibold text-teal-700' : 'text-slate-900')}>
        {typeof value === 'number' ? fmt(value, digits) : value ?? '—'}{unit ? <span className='ml-1 font-sans text-[11px] text-slate-500'>{unit}</span> : null}
      </span>
    </div>
  )
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  return (
    <p className={cx('rounded-md border px-2.5 py-2 text-[11px] leading-relaxed',
      tone === 'info' && 'border-sky-100 bg-sky-50 text-sky-900', tone === 'warn' && 'border-amber-200 bg-amber-50 text-amber-900', tone === 'ok' && 'border-emerald-200 bg-emerald-50 text-emerald-900')}>
      {children}
    </p>
  )
}

export function Stat({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: string }) {
  return (
    <div className='rounded-md border border-slate-200 bg-white px-2.5 py-1.5'>
      <div className='text-[10px] font-medium tracking-wide text-slate-500 uppercase'>{label}</div>
      <div className='font-mono text-sm font-semibold text-slate-900' style={tone ? { color: tone } : undefined}>{value}{unit && <span className='ml-1 font-sans text-[11px] font-normal text-slate-500'>{unit}</span>}</div>
    </div>
  )
}

/** Horizontal bar used for energy bars and fractions. */
export function Bar({ label, value, max, color, unit, digits = 3 }: { label: string; value: number; max: number; color: string; unit?: string; digits?: number }) {
  const w = max > 0 ? Math.max(0, Math.min(1, value / max)) * 100 : 0
  return (
    <div className='space-y-0.5'>
      <div className='flex justify-between text-[11px]'><span className='text-slate-600'>{label}</span><span className='font-mono text-slate-900'>{fmt(value, digits)} {unit}</span></div>
      <div className='h-2 overflow-hidden rounded bg-slate-100'><div className='h-full rounded transition-[width] duration-100' style={{ width: `${w}%`, background: color }} /></div>
    </div>
  )
}

export const cxs = cx
