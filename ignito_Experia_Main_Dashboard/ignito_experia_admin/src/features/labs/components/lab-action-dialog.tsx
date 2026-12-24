import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { type Lab, labSchema } from '../data/schema'
import { useCreateLabMutation, useUpdateLabMutation, useRuntimeTypesQuery } from '../data/api'
import { useCategoriesQuery } from '../../lab-categories/data/api'
import { cn } from '@/lib/utils'
import { LabDetailsSection } from '../lab-details/lab-details-section'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'



const formSchema = labSchema
  .omit({
    createdAt: true,
    updatedAt: true,
    isDeleted: true,
    dbId: true,
    categoryName: true,
  })
  .extend({
    isEdit: z.boolean(),
  });

type LabFormInput = z.input<typeof formSchema>;
type LabFormOutput = z.output<typeof formSchema>;

interface LabActionDialogProps {
  currentRow?: Lab
  mode: 'create' | 'edit' | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function LabActionDialog({ currentRow, mode, open, onOpenChange }: LabActionDialogProps) {
  const isEdit = mode === 'edit'
  const createMutation = useCreateLabMutation()
  const updateMutation = useUpdateLabMutation()
  const { data: runtimeTypes = [] } = useRuntimeTypesQuery()
  const { data: categoriesData } = useCategoriesQuery('all', '')
  const categories = categoriesData?.categories || []

  const form = useForm<LabFormInput, any, LabFormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      id: '', title: '', subtitle: '', logoUrl: '',
      category: '', categoryId: null, baseTokenPrice: 100, accessType: 'PAID', complexity: 'Intermediate',
      runtimeType: 'ide', runtimePort: 8080, runtimePath: '/workspace',
      containerApiEnabled: false, containerApiPort: null,
      taskDefinition: '', description: '', status: 'active',
      displayOrder: 0, isEdit: false,
    },
  })

  const resolveCategoryForRow = (row: Lab) => {
    const rawId = row.categoryId ?? (row as any).CategoryId ?? null
    if (rawId != null && Number.isFinite(Number(rawId))) {
      const idNum = Number(rawId)
      const byId = categories.find((c) => Number(c.categoryId) === idNum)
      if (byId) {
        return { categoryId: Number(byId.categoryId), category: byId.categoryName }
      }
      return {
        categoryId: idNum,
        category: row.categoryName || row.category || '',
      }
    }
    const nameKey = String(row.categoryName || row.category || (row as any).Category || '').trim().toLowerCase()
    if (nameKey && categories.length > 0) {
      const byName = categories.find((c) => String(c.categoryName || '').trim().toLowerCase() === nameKey)
      if (byName) {
        return { categoryId: Number(byName.categoryId), category: byName.categoryName }
      }
    }
    return { categoryId: null, category: row.categoryName || row.category || '' }
  }

  useEffect(() => {
    if (!open) return
    if (isEdit && currentRow) {
      const resolved = resolveCategoryForRow(currentRow)
      form.reset({
        id: currentRow.id,
        title: currentRow.title,
        subtitle: currentRow.subtitle || '',
        logoUrl: currentRow.logoUrl || '',
        category: resolved.category,
        categoryId: resolved.categoryId,
        baseTokenPrice: currentRow.baseTokenPrice ?? 100,
        accessType: currentRow.accessType === 'FREE' ? 'FREE' : 'PAID',
        complexity: currentRow.complexity || 'Intermediate',
        runtimeType: currentRow.runtimeType || 'ide',
        runtimePort: currentRow.runtimePort || null,
        runtimePath: currentRow.runtimePath || '/workspace',
        containerApiEnabled: currentRow.containerApiEnabled || false,
        containerApiPort: currentRow.containerApiPort || null,
        taskDefinition: currentRow.taskDefinition || '',
        description: currentRow.description || '',
        status: currentRow.status || 'active',
        displayOrder: currentRow.displayOrder || 0,
        isEdit: true,
      })
    } else {
      form.reset({
        id: '', title: '', subtitle: '', logoUrl: '',
        category: '', categoryId: null, baseTokenPrice: 100, accessType: 'PAID', complexity: 'Intermediate',
        runtimeType: 'ide', runtimePort: 8080, runtimePath: '/workspace',
        containerApiEnabled: false, containerApiPort: null,
        taskDefinition: '', description: '', status: 'active',
        displayOrder: 0, isEdit: false,
      })
    }
  }, [open, currentRow, isEdit, form])

  // Re-sync the category selection once categories finish loading (without overwriting manual edits).
  useEffect(() => {
    if (!open || !isEdit || !currentRow || categories.length === 0) return
    if (form.getFieldState('categoryId').isDirty) return
    const resolved = resolveCategoryForRow(currentRow)
    const currentVal = form.getValues('categoryId')
    if (resolved.categoryId != null && (currentVal == null || Number(currentVal) !== Number(resolved.categoryId))) {
      form.setValue('categoryId', resolved.categoryId, { shouldDirty: false })
      form.setValue('category', resolved.category, { shouldDirty: false })
    } else if (resolved.categoryId != null && !form.getValues('category') && resolved.category) {
      form.setValue('category', resolved.category, { shouldDirty: false })
    }
  }, [open, isEdit, currentRow, categories, form])

  const accessType = form.watch('accessType') === 'FREE' ? 'FREE' : 'PAID'
  const selectedCategoryId = form.watch('categoryId')
  const selectedCategoryName = form.watch('category')
  const selectedCategoryValue = selectedCategoryId != null ? String(selectedCategoryId) : '__none__'
  const hasSelectedCategoryInList = useMemo(
    () =>
      selectedCategoryId != null &&
      categories.some((c) => Number(c.categoryId) === Number(selectedCategoryId)),
    [categories, selectedCategoryId]
  )

  const onSubmit = async (values: LabFormOutput) => {
    try {
      const matchedCat =
        values.categoryId != null
          ? categories.find((c) => Number(c.categoryId) === Number(values.categoryId))
          : null
      const payload = {
        ...values,
        category: matchedCat?.categoryName || (values.categoryId != null ? values.category : ''),
        runtimeType: values.runtimeType?.trim() || 'browser',
      }
      if (isEdit && currentRow) {
        // The short description is saved by the Lab Details section; leaving it out here keeps
        // the two saves independent (the backend keeps the stored description).
        const { description: _description, ...configuration } = payload
        await updateMutation.mutateAsync({ labId: currentRow.id, payload: configuration })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch {
      toast.error('Failed to save lab.')
    }
  }

  if (!open) return null

  const isPending = createMutation.isPending || updateMutation.isPending

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => onOpenChange(false)} />
      <div className="relative glass rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col border border-border">
        <div className="p-6 border-b border-border">
          <h2 className="text-lg font-bold text-foreground">
            {isEdit ? 'Edit Lab Configuration' : 'Create New Lab'}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {isEdit ? 'Modify the settings for this lab.' : 'Configure a new lab environment for the global catalog.'}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <form id="lab-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">General Information</h3>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Lab Code" error={form.formState.errors.id?.message}>
                  <input {...form.register('id')} disabled={isEdit} placeholder="e.g. PYTHON-LAB-01"
                    className={inputCls(!!form.formState.errors.id)} />
                </Field>
                <Field label="Title" error={form.formState.errors.title?.message}>
                  <input {...form.register('title')} placeholder="Lab Title" className={inputCls(!!form.formState.errors.title)} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Subtitle">
                  <input {...form.register('subtitle')} placeholder="Brief subtitle" className={inputCls()} />
                </Field>
                <Field label="Category">
                  <Select
                    key={`cat-${currentRow?.id || 'new'}-${categories.length}-${selectedCategoryValue}`}
                    value={selectedCategoryValue}
                    onValueChange={(val) => {
                      if (!val || val === '__none__') {
                        form.setValue('categoryId', null, { shouldDirty: true })
                        form.setValue('category', '', { shouldDirty: true })
                      } else {
                        const cat = categories.find((c) => String(c.categoryId) === val)
                        form.setValue('categoryId', Number(val), { shouldDirty: true })
                        form.setValue('category', cat?.categoryName || '', { shouldDirty: true })
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="Select Category"
                      className={cn(
                        inputCls(),
                        'w-full h-[38px] justify-between font-normal text-foreground shadow-none data-[state=open]:ring-2 data-[state=open]:ring-primary/40 data-[state=open]:border-primary'
                      )}
                    >
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent
                      position="popper"
                      sideOffset={6}
                      className="z-[70] rounded-xl border border-border bg-card text-card-foreground shadow-xl p-1 max-h-60"
                    >
                      <SelectItem
                        value="__none__"
                        className="rounded-lg text-sm py-2 px-2.5 cursor-pointer focus:bg-primary/10 focus:text-primary"
                      >
                        {categories.length === 0 ? 'Uncategorized (No categories yet)' : 'Uncategorized'}
                      </SelectItem>
                      {selectedCategoryId != null && !hasSelectedCategoryInList && (
                        <SelectItem
                          value={String(selectedCategoryId)}
                          className="rounded-lg text-sm py-2 px-2.5 cursor-pointer focus:bg-primary/10 focus:text-primary"
                        >
                          {selectedCategoryName || currentRow?.categoryName || currentRow?.category || `Category #${selectedCategoryId}`}
                        </SelectItem>
                      )}
                      {categories.map((c) => (
                        <SelectItem
                          key={c.categoryId}
                          value={String(c.categoryId)}
                          className="rounded-lg text-sm py-2 px-2.5 cursor-pointer focus:bg-primary/10 focus:text-primary"
                        >
                          <span className="flex items-center gap-2">
                            <span>{c.categoryName}</span>
                            {!c.isActive && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                Inactive
                              </span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Logo URL">
                  <input {...form.register('logoUrl')} placeholder="https://..." className={inputCls()} />
                </Field>
                <Field label="Complexity">
                  <input {...form.register('complexity')} placeholder="e.g. Beginner, Intermediate" className={inputCls()} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Display Order">
                  <input type="number" {...form.register('displayOrder', { valueAsNumber: true })} className={inputCls()} />
                </Field>
              </div>
              {!isEdit && (
                <Field label="Short Description">
                  <textarea {...form.register('description')} placeholder="Shown on the lab card. Detailed content and files can be added after the lab is created." rows={3}
                    className={cn(inputCls(), 'resize-none')} />
                </Field>
              )}
            </section>

            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">Environment & Billing</h3>
              <label
                htmlFor="noTaskDefinitionCheckbox"
                className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5 cursor-pointer transition-colors hover:bg-primary/10"
              >
                <input
                  type="checkbox"
                  id="noTaskDefinitionCheckbox"
                  checked={String(form.watch('runtimeType') || '').toLowerCase() === 'browser'}
                  onChange={(e) => {
                    if (e.target.checked) {
                      form.setValue('runtimeType', 'browser', { shouldDirty: true, shouldValidate: true })
                      form.setValue('taskDefinition', '', { shouldDirty: true })
                      form.setValue('runtimePort', null, { shouldDirty: true })
                      form.setValue('runtimePath', '', { shouldDirty: true })
                      form.setValue('containerApiEnabled', false, { shouldDirty: true })
                    } else {
                      form.setValue('runtimeType', 'ide', { shouldDirty: true, shouldValidate: true })
                      form.setValue('runtimePort', 8080, { shouldDirty: true })
                      form.setValue('runtimePath', '/workspace', { shouldDirty: true })
                    }
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-foreground">
                    No Task Definition (Browser / Simulation Lab — No Docker)
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Select this for frontend/backend simulation labs (such as Physics or Chemistry) that do not use a Docker image or ECS container. Session start/stop timer and token billing still run automatically via the API.
                  </p>
                </div>
              </label>
              {!String(form.watch('taskDefinition') || '').trim() &&
                String(form.watch('runtimeType') || '').toLowerCase() !== 'browser' && (
                  <p className="text-xs rounded-lg border border-amber-300/70 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 px-3 py-2 text-amber-800 dark:text-amber-300">
                    No Task Definition is configured for this lab. If this is a frontend/backend simulation lab without Docker, check the box above so it starts directly with the timed token session.
                  </p>
                )}
              <div className="space-y-1.5">
                <span className="text-sm font-medium text-foreground">Lab Access</span>
                <div role="radiogroup" aria-label="Lab Access" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([
                    { value: 'PAID', title: 'Paid Lab', hint: 'Students use tokens (existing token pricing and deduction).' },
                    { value: 'FREE', title: 'Free Lab', hint: 'No tokens needed: students start the lab directly.' },
                  ] as const).map((opt) => {
                    const selected = accessType === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => form.setValue('accessType', opt.value, { shouldDirty: true, shouldValidate: true })}
                        className={cn(
                          'text-left rounded-xl border p-3.5 transition-colors',
                          selected
                            ? opt.value === 'FREE'
                              ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/30 ring-1 ring-emerald-500'
                              : 'border-primary bg-primary/5 ring-1 ring-primary'
                            : 'border-border hover:bg-muted/50'
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span className={cn('h-3.5 w-3.5 rounded-full border-2', selected ? (opt.value === 'FREE' ? 'border-emerald-500 bg-emerald-500' : 'border-primary bg-primary') : 'border-muted-foreground/40')} />
                          <span className="text-sm font-semibold text-foreground">{opt.title}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 pl-5">{opt.hint}</p>
                      </button>
                    )
                  })}
                </div>
              </div>
              {accessType === 'FREE' ? (
                <p className="text-xs rounded-lg border border-emerald-300/70 bg-emerald-50/80 dark:bg-emerald-950/30 dark:border-emerald-800 px-3 py-2 text-emerald-800 dark:text-emerald-300">
                  Free lab: token pricing does not apply. Students start it without tokens and nothing is deducted from their wallet. The stored price is kept in case you switch back to Paid.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Price for 60 Tokens (₹)" error={form.formState.errors.baseTokenPrice?.message}>
                    <input type="number" min={0} step={1} placeholder="100" {...form.register('baseTokenPrice', { valueAsNumber: true })} className={inputCls()} />
                  </Field>
                </div>
              )}
              {form.watch('runtimeType') !== 'browser' && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Runtime Type (Optional)" error={form.formState.errors.runtimeType?.message}>
                      <select {...form.register('runtimeType')} className={cn(inputCls(!!form.formState.errors.runtimeType), 'appearance-none')}>
                        <option value="browser">Browser / Virtual 3D Lab (No Container)</option>
                        {runtimeTypes.length > 0
                          ? runtimeTypes
                              .filter((rt) => String(rt.value).toLowerCase() !== 'browser')
                              .map((rt) => <option key={rt.value} value={rt.value}>{rt.label}</option>)
                          : ['ide', 'web', 'terminal', 'jupyter'].map((v) => (
                              <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>
                            ))
                        }
                      </select>
                    </Field>
                    <Field label="Port">
                      <input
                        type="number"
                        placeholder="8080"
                        className={inputCls()}
                        {...form.register("runtimePort", {
                          setValueAs: (v) => (v === "" || v == null ? null : Number(v)),
                        })}
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Runtime Path">
                      <input {...form.register('runtimePath')} placeholder="/workspace" className={inputCls()} />
                    </Field>
                    <Field label="Task Definition (Docker Image)">
                      <input {...form.register('taskDefinition')} placeholder="e.g. ubuntu:latest" className={inputCls()} />
                    </Field>
                  </div>
                  <div className="flex items-center gap-3">
                    <input type="checkbox" id="containerApiEnabled" {...form.register('containerApiEnabled')}
                      className="h-4 w-4 rounded border-border bg-secondary accent-primary" />
                    <label htmlFor="containerApiEnabled" className="text-sm text-foreground">Enable Container API</label>
                  </div>
                </>
              )}
            </section>

            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-2">Status</h3>
              <Field label="Lab Status">
                <select {...form.register('status')} className={cn(inputCls(), 'appearance-none')}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="maintenance">Maintenance</option>
                </select>
              </Field>
            </section>
          </form>

          {/* Separate from the lab form: saved on its own, never changes price or runtime settings. */}
          {isEdit && currentRow && (
            <div className="mt-6">
              <LabDetailsSection labId={currentRow.id} />
            </div>
          )}
        </div>

        <div className="p-6 border-t border-border flex items-center justify-end gap-3">
          <button type="button" onClick={() => onOpenChange(false)}
            className="px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-secondary transition-colors">
            Cancel
          </button>
          <button type="submit" form="lab-form" disabled={isPending}
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2">
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isPending ? 'Saving...' : 'Save Lab Configuration'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-foreground">{label}</label>
      {children}
      {error && <p className="text-[10px] text-destructive">{error}</p>}
    </div>
  )
}

function inputCls(hasError = false) {
  return cn(
    'w-full px-3 py-2 rounded-xl bg-secondary border text-sm transition-all',
    'focus:outline-none focus:ring-2 focus:ring-primary/40',
    hasError ? 'border-destructive' : 'border-border'
  )
}
