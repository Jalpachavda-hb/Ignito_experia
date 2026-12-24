import { createLazyFileRoute, Navigate, useNavigate, useSearch } from '@tanstack/react-router'
import ScienceCatalog from '@/features/science-lab/Catalog'
import SciencePlayer from '@/features/science-lab/Player'
import { findDefinition } from '@/features/science-lab/registry'

/**
 * /student/science-lab?subject=chemistry[&sim=<id>] — 3D chemistry experiment catalogue and player.
 * Physics simulations now live inside the Physics Lab; the physics catalogue here redirects there.
 * Mathematics experiments live in /student/math-lab; links to them here redirect there.
 */
function ScienceLab() {
  const search = useSearch({ from: '/_authenticated/student/science-lab' })
  const navigate = useNavigate()
  const sim = search.sim ? findDefinition(search.sim) : null
  const subject = search.subject ?? sim?.subject ?? 'chemistry'
  if (subject === 'physics' && !search.sim) return <Navigate to='/student/physics-lab' />
  // Mathematics has its own lab page (old or owner-preview links may still point here)
  if (subject === 'mathematics') return <Navigate to='/student/math-lab' search={{ sim: search.sim, category: search.category }} />
  const backToLab = () => navigate({ to: subject === 'physics' ? '/student/physics-lab' : '/student/chemistry' })
  return (
    <div className='h-screen min-h-0'>
      {search.sim ? (
        <SciencePlayer simId={search.sim} onBack={() => navigate({ to: '/student/science-lab', search: { subject, category: sim?.category } })} />
      ) : (
        <ScienceCatalog subject={subject} category={search.category} onBack={backToLab} onSubject={(s) => navigate({ to: '/student/science-lab', search: { subject: s } })} onOpen={(id) => navigate({ to: '/student/science-lab', search: { subject, sim: id } })} />
      )}
    </div>
  )
}

export const Route = createLazyFileRoute('/_authenticated/student/science-lab/')({ component: ScienceLab })
