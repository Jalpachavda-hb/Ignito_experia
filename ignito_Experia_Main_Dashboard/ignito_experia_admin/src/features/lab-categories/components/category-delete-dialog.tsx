import { AlertTriangle, Loader2 } from 'lucide-react'
import { useDeleteCategoryMutation } from '../data/api'
import type { LabCategory } from '../data/schema'

interface CategoryDeleteDialogProps {
  category?: LabCategory | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CategoryDeleteDialog({ category, open, onOpenChange }: CategoryDeleteDialogProps) {
  const deleteMutation = useDeleteCategoryMutation()

  if (!category || !open) return null

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(category.categoryId)
      onOpenChange(false)
    } catch {
      // toast handled by mutation
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => !deleteMutation.isPending && onOpenChange(false)}
      />
      <div className="relative glass bg-card rounded-2xl w-full max-w-md border border-border p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-destructive/10 border border-destructive/20 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-5 w-5 text-destructive" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">Delete Lab Category</h2>
            <p className="text-xs text-muted-foreground">This action cannot be undone.</p>
          </div>
        </div>

        <div className="rounded-xl bg-destructive/5 border border-destructive/20 p-4 text-sm text-foreground space-y-1.5">
          <p>
            Are you sure you want to delete{' '}
            <strong className="text-destructive">{category.categoryName}</strong>?
          </p>
          <p className="text-xs text-muted-foreground">
            {category.labCount > 0
              ? `${category.labCount} assigned lab${category.labCount === 1 ? '' : 's'} will remain safe and automatically move to Uncategorized.`
              : 'No labs are currently assigned to this category.'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={deleteMutation.isPending}
            className="px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-secondary transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleteMutation.isPending}
            className="px-4 py-2 rounded-xl bg-destructive text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
          >
            {deleteMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {deleteMutation.isPending ? 'Deleting...' : 'Delete Category'}
          </button>
        </div>
      </div>
    </div>
  )
}
