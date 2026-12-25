import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, apiRequest } from '@/services/api'
import type { CategoryLabItem, LabCategory } from './schema'

export interface CategoriesListResponse {
  success: boolean
  categories: LabCategory[]
  uncategorizedCount: number
  activeUncategorizedCount: number
}

export interface CategoryPayload {
  categoryName: string
  description?: string
  image?: string
  displayOrder?: number
  isActive?: boolean
  labIds?: (number | string)[]
}

export function useCategoriesQuery(status?: string, search?: string) {
  return useQuery({
    queryKey: ['owner-categories', status || 'all', search || ''],
    queryFn: async (): Promise<CategoriesListResponse> => {
      const params = new URLSearchParams()
      if (status && status !== 'all') params.set('status', status)
      if (search && search.trim()) params.set('search', search.trim())
      const qs = params.toString()
      return await apiRequest<CategoriesListResponse>(`/admin/categories${qs ? `?${qs}` : ''}`)
    },
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  })
}

export function useCategoryDetailsQuery(categoryId: number | null, enabled = true) {
  return useQuery({
    queryKey: ['owner-category-detail', categoryId],
    enabled: Boolean(categoryId && enabled),
    queryFn: async (): Promise<LabCategory> => {
      const data = await apiRequest<{ success: boolean; category: LabCategory }>(
        `/admin/categories/${categoryId}`
      )
      return data.category
    },
  })
}

export function useAvailableLabsQuery(enabled = true) {
  return useQuery({
    queryKey: ['owner-available-labs'],
    enabled,
    queryFn: async (): Promise<CategoryLabItem[]> => {
      const data = await apiRequest<{ success: boolean; labs: CategoryLabItem[] }>(
        '/admin/categories/available-labs'
      )
      return data?.labs || []
    },
    staleTime: 15 * 1000,
  })
}

function invalidateCategoryQueries(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['owner-categories'] })
  queryClient.invalidateQueries({ queryKey: ['owner-category-detail'] })
  queryClient.invalidateQueries({ queryKey: ['owner-available-labs'] })
  queryClient.invalidateQueries({ queryKey: ['owner-labs'] })
}

export function useCreateCategoryMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: CategoryPayload) => {
      return await apiRequest<{ success: boolean; category: LabCategory }>('/admin/categories', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    },
    onSuccess: () => {
      invalidateCategoryQueries(queryClient)
      toast.success('Category created successfully!')
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to create category'
      toast.error(msg)
    },
  })
}

export function useUpdateCategoryMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ categoryId, payload }: { categoryId: number; payload: CategoryPayload }) => {
      return await apiRequest<{ success: boolean; category: LabCategory }>(
        `/admin/categories/${categoryId}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      )
    },
    onSuccess: () => {
      invalidateCategoryQueries(queryClient)
      toast.success('Category updated successfully!')
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to update category'
      toast.error(msg)
    },
  })
}

export function useUpdateCategoryStatusMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ categoryId, isActive }: { categoryId: number; isActive: boolean }) => {
      return await apiRequest<{ success: boolean; category: LabCategory }>(
        `/admin/categories/${categoryId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isActive }),
        }
      )
    },
    onSuccess: (_, variables) => {
      invalidateCategoryQueries(queryClient)
      toast.success(`Category ${variables.isActive ? 'activated' : 'deactivated'}!`)
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to update status'
      toast.error(msg)
    },
  })
}

export function useDeleteCategoryMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (categoryId: number) => {
      return await apiRequest<{ success: boolean }>(`/admin/categories/${categoryId}`, {
        method: 'DELETE',
      })
    },
    onSuccess: () => {
      invalidateCategoryQueries(queryClient)
      toast.success('Category deleted. Assigned labs moved to Uncategorized.')
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to delete category'
      toast.error(msg)
    },
  })
}

export async function uploadCategoryImage(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('file', file)
  const res = await api.post<{ success: boolean; url?: string; relativeUrl?: string }>('/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return res.data?.url || res.data?.relativeUrl || ''
}
