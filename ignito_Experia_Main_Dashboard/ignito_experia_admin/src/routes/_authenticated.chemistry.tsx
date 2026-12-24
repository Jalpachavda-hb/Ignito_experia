import { createFileRoute } from '@tanstack/react-router'
import ChemistryView from '@/features/chemistry'

export const Route = createFileRoute('/_authenticated/chemistry')({
  component: ChemistryView,
})
