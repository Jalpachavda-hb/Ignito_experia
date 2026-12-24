import { useState } from 'react'
import { Check, FolderTree, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCategoriesQuery,
  useCreateCategoryMutation,
  useDeleteCategoryMutation,
  useUpdateCategoryMutation,
} from '../../lab-categories/data/api'
import type { LabCategory } from '../../lab-categories/data/schema'

interface QuickCategoryModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function QuickCategoryModal({ open, onOpenChange }: QuickCategoryModalProps) {
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingName, setEditingName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  const { data, isLoading } = useCategoriesQuery('all', '')
  const createMutation = useCreateCategoryMutation()
  const updateMutation = useUpdateCategoryMutation()
  const deleteMutation = useDeleteCategoryMutation()

  const categories = data?.categories || []
  const isBusy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed) {
      toast.error('Category name is required')
      return
    }
    try {
      await createMutation.mutateAsync({
        categoryName: trimmed,
        isActive: true,
        displayOrder: categories.length,
      })
      setNewName('')
    } catch {
      // toast handled in mutation
    }
  }

  const startEdit = (cat: LabCategory) => {
    setConfirmDeleteId(null)
    setEditingId(cat.categoryId)
    setEditingName(cat.categoryName)
  }

  const handleSaveEdit = async (cat: LabCategory) => {
    const trimmed = editingName.trim()
    if (!trimmed) {
      toast.error('Category name is required')
      return
    }
    try {
      await updateMutation.mutateAsync({
        categoryId: cat.categoryId,
        payload: {
          categoryName: trimmed,
          description: cat.description || '',
          image: cat.image || '',
          displayOrder: cat.displayOrder ?? 0,
          isActive: cat.isActive,
        },
      })
      setEditingId(null)
      setEditingName('')
    } catch {
      // toast handled in mutation
    }
  }

  const handleDelete = async (categoryId: number) => {
    try {
      await deleteMutation.mutateAsync(categoryId)
      setConfirmDeleteId(null)
    } catch {
      // toast handled in mutation
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => !isBusy && onOpenChange(false)}
      />

      <div className="relative glass bg-card rounded-2xl w-full max-w-lg border border-border shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <FolderTree className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Manage Categories</h2>
              <p className="text-xs text-muted-foreground">Add, edit, or delete lab categories.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isBusy}
            className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-secondary text-muted-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Add Category Single-Field Form */}
        <form onSubmit={handleCreate} className="px-6 pt-5 pb-4 border-b border-border/70 shrink-0">
          <label className="text-xs font-medium text-foreground block mb-1.5">
            Category Name <span className="text-destructive">*</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Programming, Data Science, Cloud"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-secondary border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="shrink-0 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {createMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add
            </button>
          </div>
        </form>

        {/* Existing Categories List */}
        <div className="px-6 py-4 overflow-y-auto flex-1 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Categories ({categories.length})
            </h3>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Loading categories...
            </div>
          ) : categories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-secondary/30 py-8 px-4 text-center">
              <p className="text-xs font-medium text-muted-foreground">
                No categories added yet. Enter a category name above to create one.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-xl border border-border bg-secondary/20 overflow-hidden">
              {categories.map((cat) => {
                const isEditing = editingId === cat.categoryId
                const isConfirmingDelete = confirmDeleteId === cat.categoryId

                return (
                  <div
                    key={cat.categoryId}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-secondary/50 transition-colors"
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <input
                          type="text"
                          autoFocus
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              handleSaveEdit(cat)
                            } else if (e.key === 'Escape') {
                              setEditingId(null)
                            }
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-background border border-primary/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(cat)}
                          disabled={updateMutation.isPending}
                          className="h-8 w-8 rounded-lg bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500 hover:text-white flex items-center justify-center transition-colors shrink-0"
                          title="Save"
                        >
                          {updateMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          disabled={updateMutation.isPending}
                          className="h-8 w-8 rounded-lg bg-secondary hover:bg-accent text-muted-foreground flex items-center justify-center transition-colors shrink-0"
                          title="Cancel"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : isConfirmingDelete ? (
                      <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
                        <span className="text-xs text-destructive font-medium truncate">
                          Delete &ldquo;{cat.categoryName}&rdquo;?
                          {cat.labCount > 0 ? ` (${cat.labCount} lab${cat.labCount === 1 ? '' : 's'} → Uncategorized)` : ''}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDelete(cat.categoryId)}
                            disabled={deleteMutation.isPending}
                            className="px-2.5 py-1 rounded-lg bg-destructive text-white text-xs font-semibold hover:opacity-90 flex items-center gap-1"
                          >
                            {deleteMutation.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={deleteMutation.isPending}
                            className="px-2.5 py-1 rounded-lg border border-border text-xs font-medium hover:bg-secondary"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="text-sm font-medium text-foreground truncate">
                            {cat.categoryName}
                          </span>
                          <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-secondary border border-border text-muted-foreground">
                            {cat.labCount} lab{cat.labCount === 1 ? '' : 's'}
                          </span>
                          {!cat.isActive && (
                            <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/20">
                              Inactive
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(cat)}
                            disabled={isBusy}
                            className="h-8 w-8 rounded-lg hover:bg-secondary text-muted-foreground hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
                            title="Edit category"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null)
                              setConfirmDeleteId(cat.categoryId)
                            }}
                            disabled={isBusy}
                            className="h-8 w-8 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors cursor-pointer"
                            title="Delete category"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isBusy}
            className="px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-secondary transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
