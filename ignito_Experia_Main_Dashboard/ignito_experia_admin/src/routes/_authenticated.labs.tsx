import { createFileRoute } from '@tanstack/react-router'
import LabsView from '@/features/labs'

export const Route = createFileRoute('/_authenticated/labs')({
  validateSearch: (search: Record<string, unknown>): { categoryId?: string } => ({
    categoryId: typeof search.categoryId === 'string' && search.categoryId.trim() ? search.categoryId : undefined,
  }),
  component: LabsView,
})
