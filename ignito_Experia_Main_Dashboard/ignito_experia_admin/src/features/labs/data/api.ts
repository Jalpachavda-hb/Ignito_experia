import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { Lab } from './schema'
import { apiRequest } from '@/services/api'

const mapApiToLab = (apiLab: Record<string, any>): Lab => {
  const rawCatId = apiLab.categoryId ?? apiLab.CategoryId
  const rawCatName = apiLab.categoryName ?? apiLab.CategoryName ?? null
  const rawCat = rawCatName ?? apiLab.category ?? apiLab.Category ?? ''
  return {
    id: (apiLab.labCode || apiLab.LabCode || apiLab.id || String(apiLab.dbId || apiLab.LabId || '')) as string,
    dbId: (apiLab.dbId ?? apiLab.LabId) as number,
    title: (apiLab.title || apiLab.Title || 'Untitled') as string,
    subtitle: (apiLab.subtitle || apiLab.Subtitle || '') as string,
    logoUrl: (apiLab.logoUrl || apiLab.logo || apiLab.Logo || '') as string,
    category: (rawCat || '') as string,
    categoryId: rawCatId != null && rawCatId !== '' && Number.isFinite(Number(rawCatId)) ? Number(rawCatId) : null,
    categoryName: rawCatName ? String(rawCatName) : null,
    baseTokenPrice: (apiLab.baseTokenPrice != null ? Number(apiLab.baseTokenPrice) : (apiLab.pricePer60Tokens != null ? Number(apiLab.pricePer60Tokens) : 100)) as number,
    accessType: String(apiLab.accessType ?? apiLab.AccessType ?? '').toUpperCase() === 'FREE' ? 'FREE' : 'PAID',
    complexity: (apiLab.complexity || apiLab.Complexity || '') as string,
    runtimeType: (apiLab.runtimeType || apiLab.RuntimeType || apiLab.runtime?.type || 'ide') as string,
    runtimePort: (apiLab.runtimePort ?? apiLab.RuntimePort ?? null) as number | null,
    runtimePath: (apiLab.runtimePath || apiLab.RuntimePath || '') as string,
    containerApiEnabled: Boolean(apiLab.containerApiEnabled ?? apiLab.ContainerApiEnabled),
    containerApiPort: (apiLab.containerApiPort ?? apiLab.ContainerApiPort ?? null) as number | null,
    taskDefinition: (apiLab.taskDefinition || apiLab.TaskDefinition || '') as string,
    description: (apiLab.description || apiLab.Description || '') as string,
    status: (apiLab.status || apiLab.Status || 'active') as Lab['status'],
    displayOrder: (apiLab.displayOrder ?? apiLab.DisplayOrder ?? 0) as number,
    isDeleted: Boolean(apiLab.isDeleted ?? apiLab.IsDeleted),
    createdAt: apiLab.createdAt ? new Date(apiLab.createdAt as string) : new Date(),
    updatedAt: apiLab.updatedAt ? new Date(apiLab.updatedAt as string) : new Date(),
  }
}

const mapLabToPayload = (lab: Partial<Lab>) => ({
  labCode: lab.id || `lab-${Date.now()}`,
  title: lab.title,
  subtitle: lab.subtitle || '',
  logoUrl: lab.logoUrl || '',
  baseTokenPrice: lab.baseTokenPrice != null ? Number(lab.baseTokenPrice) : 100,
  // Omitted when unknown: the backend then keeps the stored access type.
  ...(lab.accessType ? { accessType: lab.accessType } : {}),
  complexity: lab.complexity || '',
  category: lab.category || '',
  ...(lab.categoryId !== undefined ? { categoryId: lab.categoryId } : {}),
  // Omitted when undefined (lab edit): the backend then keeps the stored short description.
  ...(lab.description !== undefined ? { description: lab.description || '' } : {}),
  runtimeType: lab.runtimeType || 'ide',
  runtimePort: lab.runtimePort || null,
  runtimePath: lab.runtimePath || '',
  containerApiEnabled: lab.containerApiEnabled || false,
  containerApiPort: lab.containerApiPort || null,
  taskDefinition: lab.taskDefinition || '',
  displayOrder: lab.displayOrder || 0,
})

export function useLabsQuery(status?: string) {
  return useQuery({
    queryKey: ['owner-labs', status],
    queryFn: async (): Promise<Lab[]> => {
      const url = status ? `/admin/labs?status=${status}` : '/admin/labs'
      const data = await apiRequest<{ labs: any[] }>(url)
      if (data?.labs && Array.isArray(data.labs)) {
        return data.labs.map((l) => mapApiToLab(l))
      }
      return []
    },
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  })
}

export function useRuntimeTypesQuery() {
  return useQuery({
    queryKey: ['owner-runtime-types'],
    queryFn: async (): Promise<{ value: string; label: string }[]> => {
      try {
        const data = await apiRequest<{ runtimeTypes: { value: string; label: string }[] }>('/admin/runtime-types')
        return data?.runtimeTypes || []
      } catch {
        return []
      }
    },
  })
}

export function useCreateLabMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: Partial<Lab>) => {
      return await apiRequest('/admin/labs', {
        method: 'POST',
        body: JSON.stringify(mapLabToPayload(payload)),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['owner-labs'] })
      queryClient.invalidateQueries({ queryKey: ['owner-categories'] })
      queryClient.invalidateQueries({ queryKey: ['owner-category-detail'] })
      queryClient.invalidateQueries({ queryKey: ['owner-available-labs'] })
      toast.success('Lab created successfully!')
    },
    onError: (err: Error) => {
      toast.error('Failed to create lab: ' + err.message)
    },
  })
}

export function useUpdateLabMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ labId, payload }: { labId: string; payload: Partial<Lab> }) => {
      return await apiRequest(`/admin/labs/${labId}`, {
        method: 'PUT',
        body: JSON.stringify(mapLabToPayload(payload)),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['owner-labs'] })
      queryClient.invalidateQueries({ queryKey: ['owner-categories'] })
      queryClient.invalidateQueries({ queryKey: ['owner-category-detail'] })
      queryClient.invalidateQueries({ queryKey: ['owner-available-labs'] })
      toast.success('Lab updated successfully!')
    },
    onError: (err: Error) => {
      toast.error('Failed to update lab: ' + err.message)
    },
  })
}

export function useUpdateLabStatusMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ labId, status }: { labId: string; status: string }) => {
      return await apiRequest(`/admin/labs/${labId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['owner-labs'] })
      toast.success('Lab status updated!')
    },
    onError: (err: Error) => {
      toast.error('Failed to update status: ' + err.message)
    },
  })
}

export function useDeleteLabMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (labId: string) => {
      return await apiRequest(`/admin/labs/${labId}`, { method: 'DELETE' })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['owner-labs'] })
      queryClient.invalidateQueries({ queryKey: ['owner-categories'] })
      queryClient.invalidateQueries({ queryKey: ['owner-category-detail'] })
      queryClient.invalidateQueries({ queryKey: ['owner-available-labs'] })
      toast.success('Lab deleted successfully!')
    },
    onError: (err: Error) => {
      toast.error('Failed to delete lab: ' + err.message)
    },
  })
}
