import { createLazyFileRoute, useNavigate, useSearch } from '@tanstack/react-router'
import ScienceCatalog from '@/features/science-lab/Catalog'
import SciencePlayer from '@/features/science-lab/Player'
import { findDefinition } from '@/features/science-lab/registry'

/**
 * /student/math-lab[?sim=<id>|category=<id>] — the Mathematics Virtual Laboratory: 3D Linear Algebra,
 * Probability & Statistics and Queuing Theory simulations. Each experiment's code is loaded only when opened.
 */
function MathLab() {
  const search = useSearch({ from: '/_authenticated/student/math-lab' })
  const navigate = useNavigate()
  const sim = search.sim ? findDefinition(search.sim) : null
  return (
    <div className='h-screen min-h-0'>
      {search.sim ? (
        <SciencePlayer simId={search.sim} onBack={() => navigate({ to: '/student/math-lab', search: { category: sim?.category } })} />
      ) : (
        <ScienceCatalog subject='mathematics' category={search.category} onBack={() => navigate({ to: '/student/lab-catalogue' })} onSubject={() => undefined}
          onOpen={(id) => navigate({ to: '/student/math-lab', search: { sim: id } })} />
      )}
    </div>
  )
}

export const Route = createLazyFileRoute('/_authenticated/student/math-lab/')({ component: MathLab })
