import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiRequest } from '@/services/api'

const BASE = '/admin/science'
const KEY = 'owner-science-lab'
const errText = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Request failed. Please try again.'

export interface ScienceSimulationRow {
  id: string
  subject: 'chemistry' | 'physics' | 'mathematics'
  category: string
  title: string
  summary: string
  modelType: string
  covers: string[]
  isActive: boolean
  /** Owner description override; null means the catalogue summary is shown to students. */
  description: string | null
  updatedBy: string | null
  updatedAt: string | null
}

export const useScienceSimulations = () =>
  useQuery({
    queryKey: [KEY],
    queryFn: () => apiRequest<{ simulations: ScienceSimulationRow[] }>(`${BASE}/simulations`),
    refetchOnWindowFocus: false,
  })

export function useScienceSave() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { isActive?: boolean; description?: string | null }; success?: string }) =>
      apiRequest(`${BASE}/simulations/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: (_d, v) => {
      if (v.success) toast.success(v.success)
      return client.invalidateQueries({ queryKey: [KEY] })
    },
    onError: (e) => toast.error(errText(e)),
  })
}

/** Student-app URL used for preview links (set VITE_STUDENT_APP_URL); empty when not configured. */
export const studentAppUrl = () => String(import.meta.env.VITE_STUDENT_APP_URL || '').replace(/\/+$/, '')
