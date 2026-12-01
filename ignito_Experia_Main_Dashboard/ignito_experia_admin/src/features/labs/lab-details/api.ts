import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, apiRequest } from '@/services/api'

// Owner lab-details API (owner backend, owner-only routes). Independent of lab pricing:
// saving details never sends or changes BaseTokenPrice / runtime configuration.

export interface OwnerLabDetailFile {
  id: string
  name: string
  mimeType: string
  size: number
  uploadedAt?: string | null
  updatedAt?: string | null
}

export interface OwnerLabDetails {
  labId: string
  dbId: number
  title: string
  shortDescription: string
  detailsContent: string
  contentFormat: 'markdown'
  files: OwnerLabDetailFile[]
  hasDetails: boolean
  updatedAt?: string | null
  updatedBy?: number | null
}

export const ALLOWED_DOC_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.xlsx', '.png', '.jpg', '.jpeg', '.txt', '.md']
export const MAX_DOC_MB = 20
export const SHORT_DESCRIPTION_MAX = 1000
export const DETAILS_CONTENT_MAX = 50000

const base = (labId: string) => `/admin/labs/${encodeURIComponent(labId)}/details`

/** Readable message from an axios error (backend sends { message }). */
export const errorMessage = (err: unknown, fallback: string) =>
  (err as any)?.response?.data?.message || (err as Error)?.message || fallback

export const labDetailsKey = (labId: string) => ['owner-lab-details', labId]

export function useOwnerLabDetails(labId: string | undefined) {
  return useQuery({
    queryKey: labDetailsKey(labId || ''),
    enabled: Boolean(labId),
    queryFn: async () => {
      const data = await apiRequest<{ details: OwnerLabDetails }>(base(labId!))
      return data.details
    },
    refetchOnWindowFocus: false,
  })
}

const useDetailsMutation = <V,>(labId: string, fn: (vars: V) => Promise<{ details: OwnerLabDetails }>, success: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      queryClient.setQueryData(labDetailsKey(labId), data.details)
      // Lab cards in the owner list show the short description.
      queryClient.invalidateQueries({ queryKey: ['owner-labs'] })
      toast.success(success)
    },
    onError: (err) => toast.error(errorMessage(err, 'Request failed')),
  })
}

export function useSaveLabDetails(labId: string) {
  return useDetailsMutation(
    labId,
    (vars: { shortDescription: string; detailsContent: string }) =>
      apiRequest(base(labId), { method: 'PUT', body: JSON.stringify(vars) }),
    'Lab details saved',
  )
}

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } }

export function useUploadLabFiles(labId: string) {
  return useDetailsMutation(
    labId,
    async (files: File[]) => {
      const form = new FormData()
      files.forEach((f) => form.append('files', f))
      return (await api.post(`${base(labId)}/files`, form, multipart)).data
    },
    'Files uploaded',
  )
}

export function useReplaceLabFile(labId: string) {
  return useDetailsMutation(
    labId,
    async ({ fileId, file }: { fileId: string; file: File }) => {
      const form = new FormData()
      form.append('file', file)
      return (await api.put(`${base(labId)}/files/${encodeURIComponent(fileId)}`, form, multipart)).data
    },
    'File replaced',
  )
}

export function useRemoveLabFile(labId: string) {
  return useDetailsMutation(
    labId,
    async (fileId: string) => (await api.delete(`${base(labId)}/files/${encodeURIComponent(fileId)}`)).data,
    'File removed',
  )
}

/** Downloads (or opens) a stored file through the authenticated owner API. */
export async function downloadLabFile(labId: string, file: OwnerLabDetailFile, open: boolean) {
  const win = open ? window.open('', '_blank') : null
  try {
    const res = await api.get(`${base(labId)}/files/${encodeURIComponent(file.id)}`, {
      responseType: 'blob',
      params: open ? { inline: '1' } : undefined,
    })
    const url = URL.createObjectURL(res.data as Blob)
    if (win) {
      win.opener = null
      win.location.href = url
    } else {
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      document.body.appendChild(a)
      a.click()
      a.remove()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (err) {
    win?.close()
    toast.error(errorMessage(err, 'Could not download the file'))
  }
}

/** Client-side pre-check for a friendlier message; the backend validates again (type, bytes, size). */
export function precheckFile(file: File): string | null {
  const ext = `.${file.name.split('.').pop()?.toLowerCase() || ''}`
  if (!ALLOWED_DOC_EXTENSIONS.includes(ext)) return `${file.name}: type not allowed (${ALLOWED_DOC_EXTENSIONS.join(', ')})`
  if (file.size > MAX_DOC_MB * 1024 * 1024) return `${file.name} is larger than ${MAX_DOC_MB} MB`
  if (file.size === 0) return `${file.name} is empty`
  return null
}
