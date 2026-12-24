import { createFileRoute } from '@tanstack/react-router'

type MathSearch = { sim?: string; category?: string }
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

export const Route = createFileRoute('/_authenticated/student/math-lab')({
  validateSearch: (s: Record<string, unknown>): MathSearch => ({ sim: text(s.sim), category: text(s.category) }),
})
