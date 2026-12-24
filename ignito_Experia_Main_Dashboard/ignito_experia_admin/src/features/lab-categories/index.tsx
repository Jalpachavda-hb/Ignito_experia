import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  FlaskConical,
  FolderTree,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { cn, formatDateTime } from '@/lib/utils'
import {
  useCategoriesQuery,
  useUpdateCategoryStatusMutation,
} from './data/api'
import type { LabCategory } from './data/schema'
import { CategoryActionDialog } from './components/category-action-dialog'
import { CategoryDeleteDialog } from './components/category-delete-dialog'

export default function LabCategoriesView() {
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [dialogMode, setDialogMode] = useState<'create' | 'edit' | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<LabCategory | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LabCategory | null>(null)

  // Always fetch full list for accurate summary cards, then filter locally for instant search/status tabs
  const { data, isLoading, isError, refetch, isFetching } = useCategoriesQuery('all', '')
  const statusMutation = useUpdateCategoryStatusMutation()

  const allCategories = data?.categories || []
  const uncategorizedCount = data?.uncategorizedCount || 0

  const stats = useMemo(() => {
    const active = allCategories.filter((c) => c.isActive).length
    const inactive = allCategories.length - active
    const totalAssigned = allCategories.reduce((sum, c) => sum + (c.labCount || 0), 0)
    return {
      total: allCategories.length,
      active,
      inactive,
      totalAssigned,
      uncategorized: uncategorizedCount,
    }
  }, [allCategories, uncategorizedCount])

  const filteredCategories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return allCategories.filter((c) => {
      if (statusFilter === 'active' && !c.isActive) return false
      if (statusFilter === 'inactive' && c.isActive) return false
      if (!q) return true
      return (
        c.categoryName.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
      )
    })
  }, [allCategories, statusFilter, searchTerm])

  const openCreate = () => {
    setSelectedCategory(null)
    setDialogMode('create')
  }

  const openEdit = (category: LabCategory) => {
    setSelectedCategory(category)
    setDialogMode('edit')
  }

  const handleToggleStatus = (category: LabCategory) => {
    statusMutation.mutate({
      categoryId: category.categoryId,
      isActive: !category.isActive,
    })
  }

  return (
    <>
      <Header>
        <Search />
        <div className="ml-auto flex items-center space-x-4">
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>

      <Main>
        <div className="space-y-6">
          {/* Page Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Lab Categories</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Organize virtual labs into dynamic categories and control how students browse the catalog.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-sm font-medium transition-colors"
                title="Refresh categories"
              >
                <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-all shadow-lg shadow-primary/20"
              >
                <Plus className="h-4 w-4" />
                Create Category
              </button>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Total Categories',
                value: stats.total,
                icon: FolderTree,
                tone: 'text-primary bg-primary/10 border-primary/20',
              },
              {
                label: 'Active Categories',
                value: stats.active,
                icon: CheckCircle2,
                tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
              },
              {
                label: 'Assigned Labs',
                value: stats.totalAssigned,
                icon: FlaskConical,
                tone: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20',
              },
              {
                label: 'Uncategorized Labs',
                value: stats.uncategorized,
                icon: Layers,
                tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="glass rounded-2xl border border-border/80 bg-card/90 p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
                  <p className="text-2xl font-bold text-foreground mt-1">{card.value}</p>
                </div>
                <div className={cn('h-10 w-10 rounded-xl border flex items-center justify-center shrink-0', card.tone)}>
                  <card.icon className="h-5 w-5" />
                </div>
              </div>
            ))}
          </div>

          {/* Filter Tabs & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              {[
                { id: 'all' as const, label: `All (${stats.total})` },
                { id: 'active' as const, label: `Active (${stats.active})` },
                { id: 'inactive' as const, label: `Inactive (${stats.inactive})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'px-4 py-2 text-xs font-semibold rounded-lg transition-all',
                    statusFilter === tab.id
                      ? 'bg-secondary text-primary shadow-sm border border-border/50'
                      : 'text-muted-foreground hover:bg-secondary/40 hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search categories..."
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-secondary border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          {/* Content */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center min-h-[280px] gap-2.5">
              <Loader2 className="h-8 w-8 text-primary animate-spin" />
              <p className="text-sm text-muted-foreground">Loading lab categories...</p>
            </div>
          ) : isError ? (
            <div className="flex items-center justify-center min-h-[280px]">
              <div className="glass rounded-xl border border-destructive/20 bg-destructive/5 px-6 py-5 text-center max-w-sm space-y-3">
                <p className="text-sm text-destructive font-semibold">Failed to load lab categories.</p>
                <p className="text-xs text-muted-foreground">
                  Please check your backend connection and try again.
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="px-4 py-1.5 rounded-lg bg-destructive text-white text-xs font-semibold hover:opacity-90"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : filteredCategories.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[280px] gap-3 rounded-2xl border border-dashed border-border bg-card/40 p-8 text-center">
              <div className="h-14 w-14 rounded-2xl bg-secondary border border-border flex items-center justify-center">
                <FolderTree className="h-6 w-6 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {allCategories.length === 0 ? 'No lab categories created yet' : 'No matching categories found'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {allCategories.length === 0
                    ? 'Create your first category and assign labs to organize the student catalog.'
                    : 'Try adjusting your search query or status filter.'}
                </p>
              </div>
              {allCategories.length === 0 && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Category
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-secondary/40 text-xs font-semibold text-muted-foreground">
                      <th className="py-3.5 px-4 w-16">Order</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Assigned Labs</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 hidden md:table-cell">Updated</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 text-sm">
                    {filteredCategories.map((cat) => (
                      <tr key={cat.categoryId} className="hover:bg-secondary/30 transition-colors">
                        <td className="py-3.5 px-4 font-mono text-xs text-muted-foreground">
                          #{cat.displayOrder}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            {cat.image ? (
                              <img
                                src={cat.image}
                                alt={cat.categoryName}
                                className="h-10 w-10 rounded-xl object-cover border border-border shrink-0"
                              />
                            ) : (
                              <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                                <FolderTree className="h-5 w-5 text-primary" />
                              </div>
                            )}
                            <div className="min-w-0 max-w-md">
                              <p className="font-semibold text-foreground truncate">
                                {cat.categoryName}
                              </p>
                              <p className="text-xs text-muted-foreground line-clamp-1">
                                {cat.description || 'No description'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => openEdit(cat)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary hover:bg-primary/10 hover:text-primary border border-border text-xs font-semibold transition-colors"
                            title="Click to assign or remove labs"
                          >
                            <FlaskConical className="h-3.5 w-3.5" />
                            {cat.labCount} Lab{cat.labCount === 1 ? '' : 's'}
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(cat)}
                            disabled={statusMutation.isPending}
                            className={cn(
                              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-all',
                              cat.isActive
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
                                : 'bg-secondary text-muted-foreground border-border hover:bg-accent'
                            )}
                          >
                            {cat.isActive ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5" />
                            )}
                            {cat.isActive ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted-foreground hidden md:table-cell">
                          {cat.updatedAt
                            ? formatDateTime(cat.updatedAt)
                            : cat.createdAt
                              ? formatDateTime(cat.createdAt)
                              : '—'}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEdit(cat)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-semibold transition-colors"
                            >
                              <Pencil className="h-3.5 w-3.5 text-primary" />
                              Edit & Assign
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(cat)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-destructive/20 bg-destructive/5 hover:bg-destructive hover:text-white text-destructive text-xs font-semibold transition-colors"
                              title="Delete category"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <CategoryActionDialog
          open={dialogMode !== null}
          mode={dialogMode}
          category={selectedCategory}
          onOpenChange={(open) => {
            if (!open) {
              setDialogMode(null)
              setTimeout(() => setSelectedCategory(null), 200)
            }
          }}
        />

        <CategoryDeleteDialog
          open={Boolean(deleteTarget)}
          category={deleteTarget}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null)
          }}
        />
      </Main>
    </>
  )
}
