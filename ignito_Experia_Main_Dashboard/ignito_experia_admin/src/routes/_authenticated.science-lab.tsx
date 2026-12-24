import { createFileRoute } from '@tanstack/react-router'
import ScienceLabAdminView from '@/features/science-lab'

export const Route = createFileRoute('/_authenticated/science-lab')({
  component: ScienceLabAdminView,
})
