import { createLazyFileRoute } from '@tanstack/react-router'
import PhysicsVirtualLab from '@/features/physics'

export const Route = createLazyFileRoute('/_authenticated/student/physics-lab/')({
  component: PhysicsVirtualLab,
})
