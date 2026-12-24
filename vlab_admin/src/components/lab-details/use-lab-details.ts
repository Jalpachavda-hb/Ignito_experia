import { useQuery } from '@tanstack/react-query'
import { fetchOwnerLabDetails } from '@/Utils/GetApiHandler'

export interface LabDetailFile {
  id: string
  name: string
  mimeType: string
  size: number
  updatedAt?: string | null
}

export interface LabDetails {
  labId: string
  title: string
  subtitle?: string
  shortDescription: string
  detailsContent: string
  contentFormat: 'markdown'
  files: LabDetailFile[]
  hasDetails: boolean
  updatedAt?: string | null
}

/**
 * Owner-managed details of one lab (GET /labs/:labId/details), shared by the student and tenant
 * admin dashboards. Keyed by lab id, so one lab's details can never show in another lab's modal;
 * cached briefly so reopening the modal does not refetch. 404 = the lab has no details record.
 */
/** Error thrown by the API helpers (GetApiHandler adds the HTTP status). */
export type ApiError = Error & { status?: number }

export function useLabDetails(labId: string | null | undefined, enabled = true) {
  return useQuery<LabDetails, ApiError>({
    queryKey: ['lab-details', labId],
    enabled: Boolean(labId) && enabled,
    staleTime: 60 * 1000,
    retry: (count, err) => err?.status !== 404 && err?.status !== 400 && count < 2,
    queryFn: async (): Promise<LabDetails> => {
      const res = (await fetchOwnerLabDetails(String(labId))) as { details?: LabDetails }
      if (!res?.details) throw Object.assign(new Error('Lab details response was empty'), { status: 502 })
      return res.details as LabDetails
    },
  })
}
