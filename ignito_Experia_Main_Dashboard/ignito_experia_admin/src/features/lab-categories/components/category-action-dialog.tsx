import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Check,
  FlaskConical,
  FolderTree,
  ImagePlus,
  Loader2,
  Search,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  categoryFormSchema,
  type CategoryFormValues,
  type CategoryLabItem,
  type LabCategory,
} from '../data/schema'
import {
  uploadCategoryImage,
  useAvailableLabsQuery,
  useCategoryDetailsQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
} from '../data/api'

interface CategoryActionDialogProps {
  open: boolean
  mode: 'create' | 'edit' | null
  category?: LabCategory | null
  initialSection?: 'details' | 'labs'
  onOpenChange: (open: boolean) => void
}

type LabFilterMode = 'all' | 'unassigned' | 'selected'

export function CategoryActionDialog({
  open,
  mode,
  category,
  onOpenChange,
}: CategoryActionDialogProps) {
  const isEdit = mode === 'edit' && Boolean(category?.categoryId)
  const categoryId = isEdit ? category!.categoryId : null

  const createMutation = useCreateCategoryMutation()
  const updateMutation = useUpdateCategoryMutation()
  const { data: availableLabs = [], isLoading: labsLoading } = useAvailableLabsQuery(open)
  const { data: categoryDetail, isLoading: detailLoading } = useCategoryDetailsQuery(categoryId, open && isEdit)

  const [selectedLabIds, setSelectedLabIds] = useState<number[]>([])
  const [labSearch, setLabSearch] = useState('')
  const [labFilter, setLabFilter] = useState<LabFilterMode>('all')
  const [uploadingImage, setUploadingImage] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema) as any,
    defaultValues: {
      categoryName: '',
      description: '',
      image: '',
      displayOrder: 0,
      isActive: true,
    },
  })

  // Initialize form & selected labs when modal opens
  useEffect(() => {
    if (!open) return
    setLabSearch('')
    setLabFilter('all')

    if (isEdit && category) {
      const source = categoryDetail || category
      form.reset({
        categoryName: source.categoryName || '',
        description: source.description || '',
        image: source.image || '',
        displayOrder: Number(source.displayOrder) || 0,
        isActive: Boolean(source.isActive),
      })
    } else {
      form.reset({
        categoryName: '',
        description: '',
        image: '',
        displayOrder: 0,
        isActive: true,
      })
      setSelectedLabIds([])
    }
  }, [open, isEdit, category, categoryDetail, form])

  // Sync selected labs from categoryDetail or availableLabs when editing
  useEffect(() => {
    if (!open || !isEdit || !categoryId) return
    if (categoryDetail?.labs) {
      setSelectedLabIds(categoryDetail.labs.map((l) => l.dbId))
    } else if (availableLabs.length > 0) {
      setSelectedLabIds(
        availableLabs.filter((l) => l.categoryId === categoryId).map((l) => l.dbId)
      )
    }
  }, [open, isEdit, categoryId, categoryDetail, availableLabs])

  const selectedSet = useMemo(() => new Set(selectedLabIds), [selectedLabIds])

  const selectedLabsList = useMemo(() => {
    const map = new Map<number, CategoryLabItem>()
    availableLabs.forEach((l) => map.set(l.dbId, l))
    return selectedLabIds.map((id) => map.get(id)).filter((x): x is CategoryLabItem => Boolean(x))
  }, [availableLabs, selectedLabIds])

  const unassignedCount = useMemo(
    () => availableLabs.filter((l) => l.categoryId == null).length,
    [availableLabs]
  )

  const filteredLabs = useMemo(() => {
    const q = labSearch.trim().toLowerCase()
    return availableLabs.filter((lab) => {
      if (labFilter === 'unassigned' && lab.categoryId != null && !selectedSet.has(lab.dbId)) {
        return false
      }
      if (labFilter === 'selected' && !selectedSet.has(lab.dbId)) {
        return false
      }
      if (!q) return true
      return (
        lab.title.toLowerCase().includes(q) ||
        lab.labCode.toLowerCase().includes(q) ||
        (lab.runtimeType || '').toLowerCase().includes(q) ||
        (lab.categoryName || '').toLowerCase().includes(q)
      )
    })
  }, [availableLabs, labSearch, labFilter, selectedSet])

  const toggleLab = (dbId: number) => {
    setSelectedLabIds((prev) =>
      prev.includes(dbId) ? prev.filter((id) => id !== dbId) : [...prev, dbId]
    )
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingImage(true)
    try {
      const url = await uploadCategoryImage(file)
      if (url) {
        form.setValue('image', url, { shouldDirty: true })
        toast.success('Category image uploaded')
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to upload image')
    } finally {
      setUploadingImage(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onSubmit = async (values: CategoryFormValues) => {
    const payload = {
      categoryName: values.categoryName.trim(),
      description: values.description?.trim() || '',
      image: values.image?.trim() || '',
      displayOrder: Number(values.displayOrder) || 0,
      isActive: Boolean(values.isActive),
      labIds: selectedLabIds,
    }

    try {
      if (isEdit && categoryId) {
        await updateMutation.mutateAsync({ categoryId, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch {
      // toast handled in mutation
    }
  }

  if (!open) return null

  const isPending = createMutation.isPending || updateMutation.isPending
  const imageValue = form.watch('image')
  const isActiveValue = form.watch('isActive')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => !isPending && onOpenChange(false)}
      />

      <div className="relative glass bg-card rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col border border-border shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <FolderTree className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                {isEdit ? `Edit Category: ${category?.categoryName}` : 'Create Lab Category'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {isEdit
                  ? 'Update category metadata and manage assigned labs.'
                  : 'Create a category and optionally assign labs right away.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
            className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-secondary text-muted-foreground transition-colors"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form
          id="category-action-form"
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex-1 overflow-y-auto p-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Category Details */}
            <div className="lg:col-span-5 space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">
                Category Information
              </h3>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Category Name <span className="text-destructive">*</span>
                </label>
                <input
                  {...form.register('categoryName')}
                  placeholder="e.g. Programming, Data Science, Cloud"
                  className={cn(
                    'w-full px-3 py-2 rounded-xl bg-secondary border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-primary/40',
                    form.formState.errors.categoryName ? 'border-destructive' : 'border-border'
                  )}
                />
                {form.formState.errors.categoryName && (
                  <p className="text-[11px] text-destructive">
                    {form.formState.errors.categoryName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Description</label>
                <textarea
                  {...form.register('description')}
                  rows={3}
                  placeholder="Brief description shown to students when browsing this category..."
                  className="w-full px-3 py-2 rounded-xl bg-secondary border border-border text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Category Image / Icon (Optional)
                </label>
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-secondary border border-border flex items-center justify-center overflow-hidden shrink-0">
                    {imageValue ? (
                      <img src={imageValue} alt="Preview" className="h-full w-full object-cover" />
                    ) : (
                      <FolderTree className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      {...form.register('image')}
                      placeholder="https://... or upload an icon"
                      className="w-full px-3 py-2 rounded-xl bg-secondary border border-border text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingImage}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium transition-colors"
                      >
                        {uploadingImage ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="h-3.5 w-3.5" />
                        )}
                        {uploadingImage ? 'Uploading...' : 'Upload Image'}
                      </button>
                      {imageValue && (
                        <button
                          type="button"
                          onClick={() => form.setValue('image', '', { shouldDirty: true })}
                          className="text-xs text-muted-foreground hover:text-destructive transition-colors"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Display Order</label>
                  <input
                    type="number"
                    {...form.register('displayOrder', { valueAsNumber: true })}
                    className="w-full px-3 py-2 rounded-xl bg-secondary border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <p className="text-[11px] text-muted-foreground">Lower numbers appear first.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Visibility Status</label>
                  <button
                    type="button"
                    onClick={() => form.setValue('isActive', !isActiveValue, { shouldDirty: true })}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2 rounded-xl border text-sm font-medium transition-all',
                      isActiveValue
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-secondary border-border text-muted-foreground'
                    )}
                  >
                    <span>{isActiveValue ? 'Active' : 'Inactive'}</span>
                    <span
                      className={cn(
                        'h-2.5 w-2.5 rounded-full',
                        isActiveValue ? 'bg-emerald-500' : 'bg-muted-foreground'
                      )}
                    />
                  </button>
                  <p className="text-[11px] text-muted-foreground">
                    Only active categories appear to students.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: Lab Assignment */}
            <div className="lg:col-span-7 flex flex-col space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Assign Labs ({selectedLabIds.length} selected)
                </h3>
                {selectedLabIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedLabIds([])}
                    className="text-xs font-medium text-destructive hover:underline"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {/* Selected Labs Chips */}
              {selectedLabsList.length > 0 && (
                <div className="rounded-xl bg-primary/5 border border-primary/20 p-2.5">
                  <p className="text-[11px] font-semibold text-primary mb-1.5 uppercase tracking-wide">
                    Selected Labs ({selectedLabsList.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {selectedLabsList.map((lab) => (
                      <span
                        key={lab.dbId}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border text-xs font-medium text-foreground shadow-2xs"
                      >
                        <span className="truncate max-w-[160px]">{lab.title}</span>
                        <button
                          type="button"
                          onClick={() => toggleLab(lab.dbId)}
                          className="text-muted-foreground hover:text-destructive transition-colors"
                          title={`Remove ${lab.title}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Search + Filter Pills */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={labSearch}
                    onChange={(e) => setLabSearch(e.target.value)}
                    placeholder="Search labs by name, code, or runtime..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-secondary border border-border text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div className="flex items-center gap-1 bg-secondary border border-border p-1 rounded-xl shrink-0">
                  {[
                    { id: 'all' as const, label: `All (${availableLabs.length})` },
                    { id: 'unassigned' as const, label: `Unassigned (${unassignedCount})` },
                    { id: 'selected' as const, label: `Selected (${selectedLabIds.length})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLabFilter(f.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all',
                        labFilter === f.id
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Labs Multi-Select List */}
              <div className="border border-border rounded-xl bg-secondary/30 overflow-hidden flex-1 min-h-[280px] max-h-[340px] overflow-y-auto divide-y divide-border/60">
                {labsLoading || (isEdit && detailLoading && availableLabs.length === 0) ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-2">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    <p className="text-xs text-muted-foreground">Loading available labs...</p>
                  </div>
                ) : filteredLabs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-2 text-center px-4">
                    <FlaskConical className="h-6 w-6 text-muted-foreground opacity-60" />
                    <p className="text-xs font-medium text-muted-foreground">
                      No labs match your search or filter.
                    </p>
                  </div>
                ) : (
                  filteredLabs.map((lab) => {
                    const checked = selectedSet.has(lab.dbId)
                    const inOtherCategory =
                      lab.categoryId != null && lab.categoryId !== categoryId && lab.categoryName

                    return (
                      <label
                        key={lab.dbId}
                        className={cn(
                          'flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-secondary/70',
                          checked && 'bg-primary/5'
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            onClick={() => toggleLab(lab.dbId)}
                            className={cn(
                              'h-4.5 w-4.5 rounded-md border flex items-center justify-center shrink-0 transition-all',
                              checked
                                ? 'bg-primary border-primary text-primary-foreground'
                                : 'border-border bg-background'
                            )}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </button>

                          {lab.logoUrl ? (
                            <img
                              src={lab.logoUrl}
                              alt=""
                              className="h-8 w-8 rounded-lg object-cover border border-border/60 shrink-0"
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                              <FlaskConical className="h-4 w-4 text-primary" />
                            </div>
                          )}

                          <div className="min-w-0" onClick={() => toggleLab(lab.dbId)}>
                            <p className="text-xs font-semibold text-foreground truncate">
                              {lab.title}
                            </p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[10px] font-mono text-muted-foreground truncate">
                                {lab.labCode}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-secondary border border-border font-mono uppercase">
                                {lab.runtimeType || 'ide'}
                              </span>
                              {lab.status !== 'active' && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-600 border border-amber-500/20">
                                  {lab.status}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          {inOtherCategory ? (
                            <span
                              className={cn(
                                'inline-block text-[10px] font-medium px-2 py-0.5 rounded-full border',
                                checked
                                  ? 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                                  : 'bg-secondary text-muted-foreground border-border'
                              )}
                              title={
                                checked
                                  ? `Will move from ${lab.categoryName} to this category`
                                  : `Currently assigned to ${lab.categoryName}`
                              }
                            >
                              {checked ? `Move from: ${lab.categoryName}` : `In: ${lab.categoryName}`}
                            </span>
                          ) : checked ? (
                            <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                              Assigned
                            </span>
                          ) : (
                            <span className="inline-block text-[10px] text-muted-foreground">
                              Uncategorized
                            </span>
                          )}
                        </div>
                      </label>
                    )
                  })
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Each lab belongs to one category. Selecting a lab currently in another category will
                move it to this category when saved.
              </p>
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
            className="px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-secondary transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="category-action-form"
            disabled={isPending}
            className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
          >
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isPending ? 'Saving...' : isEdit ? 'Save Category' : 'Create Category'}
          </button>
        </div>
      </div>
    </div>
  )
}
