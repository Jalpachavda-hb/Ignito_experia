import { createLazyFileRoute } from '@tanstack/react-router'
import ChemistryReview from '@/features/chemistry/faculty'

export const Route = createLazyFileRoute('/_authenticated/chemistry-review/')({
  component: ChemistryReview,
})
