import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiRequest } from '@/services/api'

export type Kind = 'experiments' | 'chemicals' | 'reactions'
export type ReviewState = 'NONE' | 'DRAFT' | 'VALIDATED' | 'APPROVED'
// Definitions are open JSON documents checked by the server's validator.
export type Definition = Record<string, unknown> & { id: string }

export interface RecordRow {
  id: string
  name: string
  info: string
  category: string
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED'
  reviewState: ReviewState
  version: number
  builtIn: boolean
  hasDraft: boolean
  updatedAt: string
}
export interface FullRecord extends Omit<RecordRow, 'info' | 'category'> {
  data: Definition | null
  draft: Definition | null
  validation: { ok: boolean; errors: string[]; warnings: string[]; checkedAt: string } | null
  approvedBy: string | null
}
export interface Category {
  id: string
  name: string
  description: string | null
  displayOrder: number
  isActive: number
}
export interface Equipment {
  id: string
  name: string
  group: string
  capacityMl: number | null
  description: string | null
  isActive: number
}
interface Count {
  total: number
  published: number
  pending: number
}
export interface Overview {
  chemicals: Count
  reactions: Count
  experiments: Count
  categories: Category[]
  equipment: Equipment[]
  activity: {
    attempts: number
    submitted: number
    awaitingReview: number
    students: number
    averageScore: number | null
    byExperiment: { experimentId: string; title: string; attempts: number; submitted: number; averageScore: number | null }[]
  }
}
export interface ResultRow {
  id: string
  tenantId: string
  studentName: string | null
  title: string
  status: string
  score: number
  facultyScore: number | null
  submittedAt: string
}

const BASE = '/admin/chemistry'
const KEY = 'owner-chemistry'
const errorText = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'The request failed. Please try again.'

const useGet = <T,>(path: string, enabled = true) =>
  useQuery({ queryKey: [KEY, path], enabled, queryFn: () => apiRequest<T>(`${BASE}${path}`), refetchOnWindowFocus: false })

export const useOverview = () => useGet<{ overview: Overview }>('/overview')
export const useRecords = (kind: Kind) => useGet<{ records: RecordRow[] }>(`/${kind}`)
export const useRecord = (kind: Kind, id: string | null) => useGet<{ record: FullRecord }>(`/${kind}/${id}`, Boolean(id))
export const useResults = () => useGet<{ results: ResultRow[] }>('/results')

/** Any write; every chemistry query is refreshed afterwards. */
export function useSave() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ method, path, body }: { method: 'POST' | 'PUT'; path: string; body?: unknown; success?: string }) =>
      apiRequest<{ record?: FullRecord }>(`${BASE}${path}`, { method, body: JSON.stringify(body ?? {}) }),
    onSuccess: (_d, v) => {
      if (v.success) toast.success(v.success)
      return client.invalidateQueries({ queryKey: [KEY] })
    },
    onError: (e) => toast.error(errorText(e)),
  })
}
