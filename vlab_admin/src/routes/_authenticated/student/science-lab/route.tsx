import { createFileRoute } from '@tanstack/react-router'

type ScienceSearch = { subject?: 'chemistry' | 'physics' | 'mathematics'; sim?: string; category?: string }
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

export const Route = createFileRoute('/_authenticated/student/science-lab')({
  validateSearch: (s: Record<string, unknown>): ScienceSearch => ({
    subject: s.subject === 'physics' ? 'physics' : s.subject === 'chemistry' ? 'chemistry' : s.subject === 'mathematics' ? 'mathematics' : undefined,
    sim: text(s.sim),
    category: text(s.category),
  }),
})
