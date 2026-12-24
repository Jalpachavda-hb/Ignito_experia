import { createLazyFileRoute } from '@tanstack/react-router'
import ChemistryLab from '@/features/chemistry'
import { SimulationSessionBar } from '@/components/lab-session/SimulationSessionBar'

function ChemistryLabWithTimer() {
  return (
    <div className="flex h-full min-h-screen flex-col">
      <SimulationSessionBar labLabel="Chemistry Virtual Lab" />
      <div className="flex-1 min-h-0">
        <ChemistryLab />
      </div>
    </div>
  )
}

export const Route = createLazyFileRoute('/_authenticated/student/chemistry/')({
  component: ChemistryLabWithTimer,
})
