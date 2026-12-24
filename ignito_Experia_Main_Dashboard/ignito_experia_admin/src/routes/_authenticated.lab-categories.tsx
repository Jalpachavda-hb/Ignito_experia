import { createFileRoute } from '@tanstack/react-router'
import LabCategoriesView from '@/features/lab-categories'

export const Route = createFileRoute('/_authenticated/lab-categories')({
  component: LabCategoriesView,
})
