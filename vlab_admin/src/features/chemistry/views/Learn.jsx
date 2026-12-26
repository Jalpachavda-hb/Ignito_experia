import { lazy, Suspense, useState } from 'react'
import { MODEL_DISCLAIMER, MOLECULE_MODELS, ATOM_STYLE, describeAtom, describeBond } from '@chemistry/engine/MolecularVisualizationEngine.js'
import { REFERENCES } from '@chemistry/data/references.js'
import { Accuracy, Facts, Loading, Page, Panel } from '../ui'

const MoleculeModel = lazy(() => import('../scene/Models').then((m) => ({ default: m.MoleculeModel })))
const NAMES = { H: 'Hydrogen', C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', S: 'Sulfur', Cl: 'Chlorine', Na: 'Sodium' }
const list = (values, digits, unit) => [...new Set(values.map((v) => v.toFixed(digits)))].join(', ') + unit

function Selection({ model, selected }) {
  if (!selected) return <p className='text-sm text-muted-foreground'>Select an atom or a bond in the model, or in the lists below.</p>
  if (selected.kind === 'bond') { const b = describeBond(model, selected.index); return <Facts rows={[['Bond', b.between], ['Type', b.kind], ['Length', `${b.length.toFixed(3)} Å`]]} /> }
  const a = describeAtom(model, selected.index)
  return <Facts rows={[['Atom', `${NAMES[a.element]} (${a.element})`], [model.ionic ? 'Neighbours shown' : 'Bonded to', a.neighbours.join(', ')], [model.ionic ? 'Distance' : 'Bond length', list(a.bondLengths, 3, ' Å')], ['Angles here', a.angles.length ? list(a.angles, 1, '°') : 'none (one neighbour)']]} />
}

export function Learn() {
  const [id, setId] = useState('H2O'), [selected, setSelected] = useState(null)
  const model = MOLECULE_MODELS[id]
  const button = (kind, index, text) => <button key={`${kind}${index}`} type='button' aria-pressed={selected?.kind === kind && selected.index === index} onClick={() => setSelected({ kind, index })} className='rounded border bg-white px-2 py-1 text-xs hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent'>{text}</button>
  return (
    <Page title='Learning resources' intro='Molecular models with measured geometry, and the sources behind the simulation.'>
      <div className='flex flex-wrap gap-2' role='group' aria-label='Molecule'>{Object.values(MOLECULE_MODELS).map((m) => <button key={m.id} type='button' aria-pressed={id === m.id} onClick={() => { setId(m.id); setSelected(null) }} className='rounded-md border bg-white px-3 py-1.5 text-sm hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold'>{m.formula} <span className='text-muted-foreground'>{m.name}</span></button>)}</div>
      <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]'>
        <div className='h-[52vh] min-h-80 overflow-hidden rounded-lg border'><Suspense fallback={<Loading>Loading the model…</Loading>}><MoleculeModel model={model} selected={selected} onSelect={setSelected} /></Suspense></div>
        <div className='space-y-4'>
          <Panel title={`${model.name} ${model.formula}`}><Facts rows={[['Geometry', model.geometry], ['Angles', model.angles], ['Hybridisation', model.hybridisation], ['Lone pairs', model.lonePairs], ['Dipole moment', model.dipole != null ? `${model.dipole} D` : null]]} /><p className='mt-2 text-sm'>{model.note}</p></Panel>
          <Panel title='Selection'><Selection model={model} selected={selected} /></Panel>
        </div>
      </div>
      {model.atoms.length < 12 && <div className='space-y-2'><div className='flex flex-wrap items-center gap-1.5'><span className='w-14 text-sm'>Atoms</span>{model.atoms.map((a, i) => button('atom', i, `${a[0]} ${i + 1}`))}</div><div className='flex flex-wrap items-center gap-1.5'><span className='w-14 text-sm'>Bonds</span>{model.bonds.map((b, i) => button('bond', i, `${model.atoms[b[0]][0]}${b[0] + 1}–${model.atoms[b[1]][0]}${b[1] + 1}`))}</div></div>}
      <ul className='flex flex-wrap gap-4 text-xs'>{Object.entries(ATOM_STYLE).map(([k, s]) => <li key={k} className='flex items-center gap-1.5'><span className='h-3 w-3 rounded-full border border-slate-400' style={{ background: s.color }} />{NAMES[k]}</li>)}</ul>
      <p className='rounded-md border bg-muted p-3 text-sm'>Drag to rotate, scroll to zoom, right-drag to pan. {MODEL_DISCLAIMER}</p>
      <div className='grid gap-4 lg:grid-cols-2'>
        <Panel title='How reliable are the results?'>
          <ul className='space-y-2 text-sm'>
            <li><Accuracy level='calculated' /> pH, buffers, precipitation, complexes, cell potentials and stoichiometry are solved from published constants.</li>
            <li><Accuracy level='approximate' /> Heating, evaporation, distillation and some reaction rates use simplified models. Trends are right; exact values are rounded.</li>
            <li><Accuracy level='qualitative' /> Some test-tube results show what is seen. Do not use their amounts for calculations.</li>
          </ul>
          <p className='mt-3 text-sm'>Combinations outside the validated model are refused with a message; no result is made up for them. This laboratory is a simulation and is not an instruction for handling real chemicals.</p>
        </Panel>
        <Panel title='Sources'><ul className='list-disc space-y-1 pl-5 text-sm'>{Object.values(REFERENCES).map((r) => <li key={r}>{r}</li>)}</ul></Panel>
      </div>
    </Page>
  )
}
