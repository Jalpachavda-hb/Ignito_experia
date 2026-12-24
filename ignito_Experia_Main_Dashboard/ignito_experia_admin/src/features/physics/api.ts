import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiRequest } from '@/services/api'

const BASE = '/admin/physics'
const KEY = 'owner-physics'
const errText = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Request failed. Please try again.'

export interface PhysicsOverview {
  categories: { total: number; active: number }
  experiments: { total: number; published: number; unpublished: number }
  equipment: { total: number; active: number }
  instruments: number
  constants: number
  usage: { sessions: number; uniqueUsers: number; savedConfigurations: number }
}

export interface PhysicsCategoryRow {
  id: string
  name: string
  slug: string
  description: string
  accentColor: string
  displayOrder: number
  isActive: boolean
  experimentCount: number
}

export interface PhysicsExperimentRow {
  id: string
  categoryId: string
  categoryName: string
  number: number
  title: string
  summary: string
  difficulty: string
  engineKey: string
  solverKey: string
  modelType: string
  durationMinutes: number
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED'
  isFeatured: boolean
}

export interface PhysicsEquipmentRow {
  id: string
  categoryId: string
  name: string
  group: string
  description: string
  isActive: boolean
}

export interface PhysicsConstantRow {
  symbol: string
  name: string
  value: number
  unit: string
  uncertainty: number
  source: string
  category: string
}

const useGet = <T,>(path: string) =>
  useQuery({ queryKey: [KEY, path], queryFn: () => apiRequest<T>(`${BASE}${path}`), refetchOnWindowFocus: false })

export const usePhysicsOverview = () => useGet<{ overview: PhysicsOverview }>('/overview')
export const usePhysicsCategories = () => useGet<{ categories: PhysicsCategoryRow[] }>('/categories')
export const usePhysicsExperiments = () => useGet<{ experiments: PhysicsExperimentRow[] }>('/experiments')
export const usePhysicsEquipment = () => useGet<{ equipment: PhysicsEquipmentRow[] }>('/equipment')
export const usePhysicsConstants = () => useGet<{ constants: PhysicsConstantRow[] }>('/constants')

export function usePhysicsSave() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ method, path, body }: { method: 'POST' | 'PUT'; path: string; body?: unknown; success?: string }) =>
      apiRequest(`${BASE}${path}`, { method, body: JSON.stringify(body ?? {}) }),
    onSuccess: (_d, v) => {
      if (v.success) toast.success(v.success)
      return client.invalidateQueries({ queryKey: [KEY] })
    },
    onError: (e) => toast.error(errText(e)),
  })
}
