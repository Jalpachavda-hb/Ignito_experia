import { createFileRoute } from '@tanstack/react-router'
import PhysicsAdminView from '@/features/physics'

export const Route = createFileRoute('/_authenticated/physics')({
  component: PhysicsAdminView,
})
