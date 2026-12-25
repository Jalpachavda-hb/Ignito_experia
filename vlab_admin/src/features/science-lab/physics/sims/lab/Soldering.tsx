/**
 * Soldering a through-hole joint. A two-node thermal model (iron tip and joint) runs with the solder state.
 * The solder wets only when the joint itself is above the liquidus. Solder melted on the tip forms a heat bridge.
 */
import { useRef, useState } from 'react'
import { SimLayout } from '../../../engine/Shell'
import { Graph } from '../../../engine/Graph'
import { Btn, Note, Readout, Select, Slider, Toggle } from '../../../engine/ui'
import { useOnReset, useParams, useSimFrame, useTicker, substeps } from '../../../engine/core'
import { Bench, Label } from '../../../engine/three'
import { Meter3D } from '../../instruments'
import { SOLDERS, solderStep, type SolderId } from '../../science/modernlab'

const TA = 25
type State = { Tt: number; Tj: number; t: number; vol: number; wet: number; ball: number; flux: number; hot: number; touchT: number }
const init = (Tset: number): State => ({ Tt: Tset, Tj: TA, t: 0, vol: 0, wet: 0, ball: 0, flux: 1, hot: 0, touchT: 0 })

export default function Soldering() {
  const { p, set, spec } = useParams()
  useTicker(15)
  const [alloy, setAlloy] = useState<SolderId>('sn63')
  const [touch, setTouch] = useState(false)
  const [feed, setFeed] = useState(false)
  const s = useRef<State>(init(p.Tset))
  const hist = useRef<{ Tt: [number, number][]; Tj: [number, number][] }>({ Tt: [], Tj: [] })
  const [verdict, setVerdict] = useState<string | null>(null)
  const restart = () => { s.current = init(p.Tset); hist.current = { Tt: [], Tj: [] }; setTouch(false); setFeed(false); setVerdict(null) }
  useOnReset(restart)
  const liq = SOLDERS[alloy].liquidus
  const Cj = 0.25 * p.pad, Gb = 0.02 * p.pad
  useSimFrame((dt) => {
    const st = s.current
    substeps(dt, 0.01, (h) => {
      const bridge = touch && (st.vol > 0 || st.ball > 0) && st.Tt > liq
      const n = solderStep({ Tt: st.Tt, Tj: st.Tj }, h, { Tset: p.Tset, Pmax: p.power, Ct: 8, Cj, Gc: 0.1, Gb, Ta: TA, touching: touch, bridge })
      st.Tt = n.Tt; st.Tj = n.Tj; st.t += h
      if (touch) st.touchT += h
      if (feed && touch && st.Tt > liq) {
        // Solder melts where it touches something above the liquidus: on the joint it wets and flows; on the tip alone it balls up.
        if (st.Tj > liq + 20) { st.vol += 4 * h; st.wet += 4 * h; st.ball = Math.max(0, st.ball - 2 * h) } else { st.ball += 2 * h }
      }
      if (st.Tj > liq + 20 && st.ball > 0) { const m = Math.min(st.ball, 3 * h); st.ball -= m; st.vol += m; st.wet += m } // a ball reflows once the joint is hot
      if ((st.vol > 0 || st.ball > 0) && st.Tj > 150) st.flux = Math.max(0, st.flux - h / 6) // rosin flux is spent in about 6 s
      if (st.Tj > 400) st.hot += h
    })
    const H = hist.current
    H.Tt.push([st.t, st.Tt]); H.Tj.push([st.t, st.Tj])
    if (H.Tt.length > 900) { H.Tt.shift(); H.Tj.shift() }
  })
  const st = s.current
  const judge = () => {
    if (st.vol + st.ball < 0.3) return 'No solder on the joint.'
    if (st.hot > 3) return 'Overheated: the pad is lifting and the board is scorched. Lower the temperature or the contact time.'
    if (st.wet < 0.5 * (st.vol + st.ball) || st.ball > 1) return 'Cold joint: the solder balled on the tip and lead without wetting the pad (dull, convex). Heat the joint, not the solder.'
    if (st.flux <= 0) return 'Grainy joint: the flux burnt off before the iron was removed. Work faster or add flux.'
    if (st.vol < 3) return 'Insufficient solder: the fillet does not cover the pad.'
    if (st.vol > 12) return 'Too much solder: a blob hides the joint and risks a bridge.'
    return 'Good joint: shiny concave fillet; the pad and lead are both wetted.'
  }
  const lift = () => { setTouch(false); setFeed(false); setVerdict(judge()) }
  const r = 0.12 * Math.sqrt(p.pad)
  const wetFrac = Math.min(1, st.vol / 8)
  const ironPos: [number, number, number] = touch ? [0.06 + r * 0.5, 0.2, 0] : [0.5, 0.55, 0]
  return (
    <SimLayout
      camera={{ position: [0.2, 0.9, 1.4], target: [0, 0.12, 0] }}
      scene={<group>
        <Bench width={2.6} depth={1.4} />
        <mesh position={[0, 0.07, 0]}><boxGeometry args={[1.4, 0.03, 0.9]} /><meshStandardMaterial color='#166534' /></mesh>
        <mesh position={[0, 0.087, 0]}><cylinderGeometry args={[r, r, 0.004, 40]} /><meshStandardMaterial color={st.hot > 3 ? '#57534e' : '#d97706'} metalness={0.8} roughness={0.3} /></mesh>
        <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.012, 0.012, 0.3, 12]} /><meshStandardMaterial color='#cbd5e1' metalness={0.9} /></mesh>
        {/* Fillet: concave cone when wetted, sphere when balled */}
        {st.vol > 0.05 && <mesh position={[0, 0.09 + 0.03 * wetFrac, 0]}><cylinderGeometry args={[0.014, r * (0.4 + 0.6 * wetFrac), 0.06 * wetFrac + 0.01, 32]} /><meshStandardMaterial color={st.flux > 0 ? '#e5e7eb' : '#9ca3af'} metalness={0.95} roughness={st.flux > 0 ? 0.12 : 0.6} /></mesh>}
        {st.ball > 0.05 && <mesh position={[ironPos[0] - 0.03, ironPos[1] - 0.05, 0]}><sphereGeometry args={[0.012 + 0.008 * Math.cbrt(st.ball), 16, 12]} /><meshStandardMaterial color='#d1d5db' metalness={0.9} roughness={0.2} /></mesh>}
        {/* Iron */}
        <group position={ironPos} rotation={[0, 0, 0.9]}>
          <mesh position={[0, 0.1, 0]}><coneGeometry args={[0.02, 0.12, 16]} /><meshStandardMaterial color={st.Tt > 250 ? '#78716c' : '#a8a29e'} metalness={0.8} /></mesh>
          <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.035, 0.035, 0.4, 20]} /><meshStandardMaterial color='#1e3a8a' /></mesh>
        </group>
        {feed && <mesh position={[-0.2, 0.16, 0.05]} rotation={[0, 0, -1.1]}><cylinderGeometry args={[0.006, 0.006, 0.4, 8]} /><meshStandardMaterial color='#d4d4d8' metalness={0.8} /></mesh>}
        <Meter3D position={[-0.55, 0.3, -0.3]} label='tip' value={st.Tt} unit='°C' digits={0} />
        <Meter3D position={[-0.25, 0.3, -0.3]} label='joint (thermocouple)' value={st.Tj} unit='°C' digits={0} color='#4ade80' />
        <Label position={[0, 0.4, 0.3]} small always>liquidus {liq} °C</Label>
      </group>}
      graph={<Graph title='Tip and joint temperature' xLabel='t (s)' yLabel='T (°C)' series={[{ label: 'tip', color: '#dc2626', points: hist.current.Tt }, { label: 'joint', color: '#2563eb', points: hist.current.Tj }]} hlines={[{ y: liq, label: 'liquidus' }]} height={150} />}
      controls={<div className='space-y-3'>
        <Select label='Solder alloy' value={alloy} onChange={setAlloy} options={(Object.keys(SOLDERS) as SolderId[]).map((k) => ({ value: k, label: SOLDERS[k].name }))} />
        <Slider spec={spec('Tset')} value={p.Tset} onChange={(v) => set('Tset', v)} />
        <Slider spec={spec('power')} value={p.power} onChange={(v) => set('power', v)} />
        <Slider spec={spec('pad')} value={p.pad} onChange={(v) => { set('pad', v); restart() }} />
        <Toggle label='Iron touching pad and lead' checked={touch} onChange={(v) => { if (!v) lift(); else { setTouch(true); setVerdict(null) } }} />
        <Toggle label='Feed solder' checked={feed} onChange={setFeed} />
        <div className='flex gap-2'><Btn tone='primary' onClick={lift} disabled={!touch}>Remove iron and inspect</Btn><Btn onClick={restart}>New joint</Btn></div>
        <Note>Press Play first. Heat the pad and lead together, then feed the solder onto the joint (not the tip).</Note>
      </div>}
      readouts={<div className='space-y-1.5'>
        <Readout label='Tip temperature' value={st.Tt} unit='°C' digits={0} />
        <Readout label='Joint temperature' value={st.Tj} unit='°C' digits={0} strong />
        <Readout label='Steady joint T (no bridge)' value={(0.1 * p.Tset + Gb * TA) / (0.1 + Gb)} unit='°C' digits={0} hint='G_c T_tip + G_b T_a over G_c + G_b' />
        <Readout label='Solder on joint' value={st.vol} unit='mm³' />
        <Readout label='Flux remaining' value={st.flux * 100} unit='%' digits={0} />
        <Readout label='Contact time' value={st.touchT} unit='s' />
        {verdict && <Note tone={verdict.startsWith('Good') ? 'ok' : 'warn'}>{verdict}</Note>}
      </div>}
      observations={<ul className='list-disc space-y-1 pl-4 text-[11px] text-slate-700'><li>A large ground pad draws heat away: with a low-power iron the joint never reaches the liquidus until a solder bridge is made.</li><li>A lead-free alloy needs about 35 °C more than eutectic Sn63.</li></ul>}
    />
  )
}
