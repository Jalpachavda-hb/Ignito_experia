import React, { useEffect, useMemo, useState } from 'react';
import { Header } from '@/components/layout/header';
import { Main } from '@/components/layout/main';
import { useLabStore } from '@/stores/labStore';
import { CatalogueLabCard } from './components/catalogue-lab-card';
import {
  LabCatalogFilters,
  EMPTY_CATALOG_FILTERS,
  applyCatalogFilters,
  type LabCatalogFilterState,
} from '../my-labs/components/lab-catalog-filters';
import { LabDetailsDialog } from '../my-labs/components/lab-details-dialog';
import {
  Code2, TerminalSquare, Database, LayoutGrid, Server, Beaker, Loader2, AlertCircle,
  Cpu, Cloud, Globe, BarChart3, Shield, Smartphone, Search, ArrowUpDown, FolderOpen, RotateCcw
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from '@tanstack/react-router';
import type { Lab, LabCategory } from '../my-labs/types';
import { getVirtualLabRoute } from '@/lib/virtual-labs';

type CategoryTabValue = 'all' | number | 'uncategorized';
type CatalogSortOption = 'default' | 'name-asc' | 'name-desc' | 'tokens-asc' | 'tokens-desc' | 'duration-asc';

export default function LabCatalogue() {
  const {
    labs,
    categories,
    uncategorizedCount: storeUncategorizedCount,
    levels,
    isLoading,
    categoriesLoading,
    error,
    categoriesError,
    loadLabs,
    loadCategories,
  } = useLabStore();
  const navigate = useNavigate();

  const [detailsLab, setDetailsLab] = useState<Lab | null>(null);
  const [filters, setFilters] = useState<LabCatalogFilterState>(EMPTY_CATALOG_FILTERS);
  const [selectedTab, setSelectedTab] = useState<CategoryTabValue>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<CatalogSortOption>('default');

  useEffect(() => {
    loadLabs();
    loadCategories();
  }, [loadLabs, loadCategories]);

  // All eligible non-retired labs
  const activeLabs = useMemo(
    () => labs.filter((l) => String(l.catalogStatus || '').toLowerCase() !== 'retired'),
    [labs]
  );

  // Active category IDs from the backend
  const activeCategoryMap = useMemo(() => {
    const map = new Map<number, LabCategory>();
    categories.forEach((cat) => {
      if (cat.isActive) map.set(Number(cat.categoryId), cat);
    });
    return map;
  }, [categories]);

  // Compute exact counts from visible eligible labs (falls back to backend counts while labs load)
  const { categoryCounts, uncategorizedLabsCount } = useMemo(() => {
    const counts = new Map<number, number>();
    let uncategorized = 0;

    if (activeLabs.length > 0) {
      activeLabs.forEach((lab) => {
        const cid = lab.categoryId != null ? Number(lab.categoryId) : null;
        if (cid != null && activeCategoryMap.has(cid)) {
          counts.set(cid, (counts.get(cid) || 0) + 1);
        } else {
          uncategorized += 1;
        }
      });
    } else {
      categories.forEach((c) => counts.set(Number(c.categoryId), Number(c.labCount) || 0));
      uncategorized = storeUncategorizedCount;
    }

    return { categoryCounts: counts, uncategorizedLabsCount: uncategorized };
  }, [activeLabs, activeCategoryMap, categories, storeUncategorizedCount]);

  // If the selected category tab disappears (e.g., deactivated or uncategorized becomes empty), reset to 'all'
  useEffect(() => {
    if (selectedTab === 'uncategorized' && uncategorizedLabsCount === 0 && !isLoading && !categoriesLoading) {
      setSelectedTab('all');
    } else if (
      typeof selectedTab === 'number' &&
      !categoriesLoading &&
      categories.length > 0 &&
      !activeCategoryMap.has(selectedTab)
    ) {
      setSelectedTab('all');
    }
  }, [selectedTab, uncategorizedLabsCount, isLoading, categoriesLoading, categories.length, activeCategoryMap]);

  // Apply level, kind, search, category tab, and sorting together without page reload
  const filteredLabs = useMemo(() => {
    const baseFiltered = applyCatalogFilters(activeLabs, { ...filters, category: 'all' });

    const byTab = baseFiltered.filter((lab) => {
      if (selectedTab === 'all') return true;
      const cid = lab.categoryId != null ? Number(lab.categoryId) : null;
      const hasValidActiveCategory = cid != null && activeCategoryMap.has(cid);
      if (selectedTab === 'uncategorized') {
        return !hasValidActiveCategory;
      }
      return hasValidActiveCategory && cid === selectedTab;
    });

    const q = searchQuery.trim().toLowerCase();
    const bySearch = !q
      ? byTab
      : byTab.filter((lab) => {
          const title = String(lab.title || lab.name || '').toLowerCase();
          const subtitle = String(lab.subtitle || '').toLowerCase();
          const desc = String(lab.description || '').toLowerCase();
          const catName = String(lab.categoryName || '').toLowerCase();
          const topics = Array.isArray(lab.topics) ? lab.topics.join(' ').toLowerCase() : '';
          return (
            title.includes(q) ||
            subtitle.includes(q) ||
            desc.includes(q) ||
            catName.includes(q) ||
            topics.includes(q)
          );
        });

    if (sortBy === 'default') return bySearch;

    return [...bySearch].sort((a, b) => {
      const nameA = String(a.title || a.name || '');
      const nameB = String(b.title || b.name || '');
      const tokensA = Number(a.credits ?? a.baseTokenPrice ?? 0);
      const tokensB = Number(b.credits ?? b.baseTokenPrice ?? 0);
      const durA = Number(a.durationMinutes ?? a.duration ?? 60);
      const durB = Number(b.durationMinutes ?? b.duration ?? 60);

      switch (sortBy) {
        case 'name-asc':
          return nameA.localeCompare(nameB);
        case 'name-desc':
          return nameB.localeCompare(nameA);
        case 'tokens-asc':
          return tokensA - tokensB || nameA.localeCompare(nameB);
        case 'tokens-desc':
          return tokensB - tokensA || nameA.localeCompare(nameB);
        case 'duration-asc':
          return durA - durB || nameA.localeCompare(nameB);
        default:
          return 0;
      }
    });
  }, [activeLabs, filters, selectedTab, activeCategoryMap, searchQuery, sortBy]);

  // Group labs for display (in All Labs mode: ordered by category displayOrder, with Uncategorized last)
  const categorizedSections = useMemo(() => {
    if (selectedTab === 'uncategorized') {
      return filteredLabs.length > 0
        ? [{ key: 'uncategorized', title: 'Uncategorized', description: 'Labs not assigned to a specific category yet.', image: '', labs: filteredLabs }]
        : [];
    }

    if (typeof selectedTab === 'number') {
      const cat = activeCategoryMap.get(selectedTab);
      if (!cat) return [];
      return filteredLabs.length > 0
        ? [{
            key: String(cat.categoryId),
            title: cat.categoryName,
            description: cat.description || '',
            image: cat.image || '',
            labs: filteredLabs,
          }]
        : [];
    }

    // 'all': group into dynamic active categories ordered by displayOrder, then Uncategorized if present
    const byCatId = new Map<number, Lab[]>();
    const uncategorized: Lab[] = [];

    filteredLabs.forEach((lab) => {
      const cid = lab.categoryId != null ? Number(lab.categoryId) : null;
      if (cid != null && activeCategoryMap.has(cid)) {
        if (!byCatId.has(cid)) byCatId.set(cid, []);
        byCatId.get(cid)!.push(lab);
      } else {
        uncategorized.push(lab);
      }
    });

    const sections: Array<{ key: string; title: string; description: string; image: string; labs: Lab[] }> = [];
    categories.forEach((cat) => {
      const items = byCatId.get(Number(cat.categoryId));
      if (items && items.length > 0) {
        sections.push({
          key: String(cat.categoryId),
          title: cat.categoryName,
          description: cat.description || '',
          image: cat.image || '',
          labs: items,
        });
      }
    });

    if (uncategorized.length > 0) {
      sections.push({
        key: 'uncategorized',
        title: 'Uncategorized',
        description: 'Additional labs without an assigned category.',
        image: '',
        labs: uncategorized,
      });
    }

    return sections;
  }, [selectedTab, filteredLabs, categories, activeCategoryMap]);

  const getCategoryIcon = (category: string) => {
    const cat = category.toLowerCase();
    if (cat.includes('programming')) return <Code2 className="w-4 h-4 text-white" />;
    if (cat.includes('web')) return <Globe className="w-4 h-4 text-white" />;
    if (cat.includes('mobile')) return <Smartphone className="w-4 h-4 text-white" />;
    if (cat.includes('linux') || cat.includes('open source') || cat.includes('shell') || cat.includes('sysadmin') || cat.includes('operating')) return <TerminalSquare className="w-4 h-4 text-white" />;
    if (cat.includes('database') || cat.includes('sql') || cat.includes('dbms')) return <Database className="w-4 h-4 text-white" />;
    if (cat.includes('.net') || cat.includes('software')) return <Server className="w-4 h-4 text-white" />;
    if (cat.includes('ai') || cat.includes('ml')) return <Cpu className="w-4 h-4 text-white" />;
    if (cat.includes('data') || cat.includes('math') || cat.includes('stat')) return <BarChart3 className="w-4 h-4 text-white" />;
    if (cat.includes('devops') || cat.includes('cloud') || cat.includes('aws')) return <Cloud className="w-4 h-4 text-white" />;
    if (cat.includes('cyber') || cat.includes('security')) return <Shield className="w-4 h-4 text-white" />;
    if (cat === 'uncategorized') return <FolderOpen className="w-4 h-4 text-white" />;
    return <LayoutGrid className="w-4 h-4 text-white" />;
  };

  const getLabId = (lab: any) => lab?.id || lab?.labId || lab?.LabId || lab?.labCode || lab?.LabCode || lab?._id || '';

  const handlePurchaseCredit = (lab?: any) => {
    const kind = String(lab?.kind || '').toLowerCase();
    const isBuiltInVirtual = kind === 'physics-virtual' || kind === 'chemistry-virtual' || kind === 'mathematics-virtual';
    if (isBuiltInVirtual) {
      const virtualRoute = getVirtualLabRoute(lab);
      if (virtualRoute) {
        navigate({ to: virtualRoute as any });
        return;
      }
    }
    navigate({ to: '/student/credit-wallet' });
  };

  // FREE lab: no purchase. My Labs starts it (same launch flow as its own Start Lab button);
  // the backend decides from the database whether the lab really is free.
  const handleStartFreeLab = (lab?: Lab | null) => {
    const labId = getLabId(lab);
    if (!labId) return;
    navigate({ to: '/student/my-labs', search: { startLab: String(labId) } as never });
  };

  const hasAnyActiveFilter =
    selectedTab !== 'all' ||
    searchQuery.trim() !== '' ||
    sortBy !== 'default' ||
    filters.levels.length > 0 ||
    filters.kind !== 'all';

  const resetAllFilters = () => {
    setSelectedTab('all');
    setSearchQuery('');
    setSortBy('default');
    setFilters(EMPTY_CATALOG_FILTERS);
  };

  const selectedCategoryInfo =
    typeof selectedTab === 'number' ? activeCategoryMap.get(selectedTab) || null : null;

  return (
    <>
      <Header className="justify-between bg-white dark:bg-card border-b border-border/40 px-6 h-16">
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 text-sm text-muted-foreground font-medium">
            <span>Dashboard</span>
            <span className="text-border">/</span>
            <span className="text-red-500 font-semibold">Lab Catalogue</span>
          </div>
        </div>
      </Header>

      <Main className="bg-[#f8fafc] dark:bg-background min-h-[calc(100vh-4rem)]">
        <div className="w-full px-4 md:px-6 xl:px-10 py-6 space-y-6 max-w-[1600px] mx-auto">

          {/* Hero Section */}
          <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 shadow-sm">
            <div className="absolute top-0 right-0 bottom-0 w-[60%] bg-gradient-to-l from-red-50/80 to-transparent pointer-events-none" />
            <div className="absolute -top-24 -right-24 w-96 h-96 bg-red-100/50 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 p-6 sm:p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-6 md:gap-8">
              <div className="max-w-xl">
                <h1 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-4">
                  Our Lab <span className="text-red-500">Catalogue</span>
                </h1>
                <p className="text-slate-500 dark:text-slate-400 text-sm md:text-base leading-relaxed">
                  Explore our hands-on virtual labs by category. Select session blocks and launch your workspace with tokens.
                </p>
              </div>

              <div className="shrink-0 bg-white/80 backdrop-blur-md border border-red-100 shadow-sm rounded-2xl p-5 flex items-center gap-5 min-w-[240px]">
                <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-red-500">
                  <Beaker className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Total Labs Available</p>
                  <p className="text-2xl font-extrabold text-slate-900 leading-none">{activeLabs.length} Labs</p>
                </div>
              </div>
            </div>
          </div>

          {(error || categoriesError) && (
            <Alert variant="destructive" className="bg-red-50 border-red-200 text-red-800">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription className="flex items-center justify-between gap-4">
                <span>{error || categoriesError}</span>
                <button
                  type="button"
                  onClick={() => {
                    loadLabs();
                    loadCategories();
                  }}
                  className="text-xs font-semibold px-3 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 shrink-0"
                >
                  Retry
                </button>
              </AlertDescription>
            </Alert>
          )}

          {isLoading && labs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-red-500 mb-4" />
              <p className="text-muted-foreground font-medium">Loading catalogue...</p>
            </div>
          ) : (
            <div className="space-y-6 pb-12">
              {/* Category Filter Tabs Section */}
              <div className="bg-white dark:bg-card rounded-2xl border border-slate-200/80 p-3 sm:p-4 shadow-2xs space-y-4">
                <div
                  className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap no-scrollbar"
                  role="tablist"
                  aria-label="Filter labs by category"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedTab === 'all'}
                    onClick={() => setSelectedTab('all')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all shrink-0 cursor-pointer ${
                      selectedTab === 'all'
                        ? 'bg-red-600 text-white border-red-600 shadow-sm shadow-red-500/20'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-red-300 hover:text-red-600 dark:bg-card dark:text-slate-200'
                    }`}
                  >
                    <span>All Labs</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        selectedTab === 'all'
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {activeLabs.length}
                    </span>
                  </button>

                  {categories.map((cat) => {
                    const active = selectedTab === cat.categoryId;
                    const count = categoryCounts.get(cat.categoryId) ?? cat.labCount ?? 0;
                    return (
                      <button
                        key={cat.categoryId}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedTab(cat.categoryId)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all shrink-0 cursor-pointer ${
                          active
                            ? 'bg-red-600 text-white border-red-600 shadow-sm shadow-red-500/20'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-red-300 hover:text-red-600 dark:bg-card dark:text-slate-200'
                        }`}
                      >
                        {cat.image && (
                          <img
                            src={cat.image}
                            alt=""
                            className="w-4 h-4 rounded object-cover shrink-0"
                          />
                        )}
                        <span>{cat.categoryName}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}

                  {uncategorizedLabsCount > 0 && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedTab === 'uncategorized'}
                      onClick={() => setSelectedTab('uncategorized')}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all shrink-0 cursor-pointer ${
                        selectedTab === 'uncategorized'
                          ? 'bg-red-600 text-white border-red-600 shadow-sm shadow-red-500/20'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-red-300 hover:text-red-600 dark:bg-card dark:text-slate-200'
                      }`}
                    >
                      <span>Uncategorized</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          selectedTab === 'uncategorized'
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {uncategorizedLabsCount}
                      </span>
                    </button>
                  )}
                </div>

                {/* Search, Sorting, and Existing Level/Kind Filters */}
                {activeLabs.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
                      <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search labs by title, topic, or description..."
                          aria-label="Search labs"
                          className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <Select value={sortBy} onValueChange={(v) => setSortBy(v as CatalogSortOption)}>
                          <SelectTrigger className="h-9 w-[180px] text-xs rounded-xl" aria-label="Sort labs">
                            <SelectValue placeholder="Sort by" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="default">Recommended Order</SelectItem>
                            <SelectItem value="name-asc">Name (A - Z)</SelectItem>
                            <SelectItem value="name-desc">Name (Z - A)</SelectItem>
                            <SelectItem value="tokens-asc">Tokens: Low to High</SelectItem>
                            <SelectItem value="tokens-desc">Tokens: High to Low</SelectItem>
                            <SelectItem value="duration-asc">Duration: Shortest</SelectItem>
                          </SelectContent>
                        </Select>

                        <Select
                          value={typeof selectedTab === 'number' ? String(selectedTab) : selectedTab}
                          onValueChange={(val) => {
                            if (val === 'all' || val === 'uncategorized') {
                              setSelectedTab(val);
                            } else {
                              setSelectedTab(Number(val));
                            }
                          }}
                        >
                          <SelectTrigger className="h-9 w-[180px] text-xs rounded-xl" aria-label="Filter by category">
                            <SelectValue placeholder="Category" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Categories ({activeLabs.length})</SelectItem>
                            {categories.map((cat) => (
                              <SelectItem key={cat.categoryId} value={String(cat.categoryId)}>
                                {cat.categoryName} ({categoryCounts.get(cat.categoryId) ?? cat.labCount ?? 0})
                              </SelectItem>
                            ))}
                            {uncategorizedLabsCount > 0 && (
                              <SelectItem value="uncategorized">
                                Uncategorized ({uncategorizedLabsCount})
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="[&>div]:mb-0">
                      <LabCatalogFilters
                        labs={activeLabs}
                        levels={levels}
                        value={filters}
                        onChange={setFilters}
                        hideCategorySelect
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Selected Category Banner (when a single category tab is active) */}
              {selectedCategoryInfo && (
                <div className="bg-white dark:bg-card rounded-2xl border border-red-100 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
                  <div className="flex items-center gap-3.5">
                    {selectedCategoryInfo.image ? (
                      <img
                        src={selectedCategoryInfo.image}
                        alt={selectedCategoryInfo.categoryName}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-red-600 flex items-center justify-center shadow-sm shrink-0">
                        {getCategoryIcon(selectedCategoryInfo.categoryName)}
                      </div>
                    )}
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                        {selectedCategoryInfo.categoryName}
                      </h2>
                      {selectedCategoryInfo.description && (
                        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                          {selectedCategoryInfo.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-red-600 bg-red-50 border border-red-100 px-3 py-1 rounded-full self-start sm:self-center shrink-0">
                    {filteredLabs.length} Lab{filteredLabs.length === 1 ? '' : 's'} Shown
                  </span>
                </div>
              )}

              {/* Lab Sections */}
              <div className="space-y-10">
                {categorizedSections.map((section) => (
                  <div key={section.key} className="space-y-5">
                    {/* In All Labs / Uncategorized view, show section header */}
                    {typeof selectedTab !== 'number' && (
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                        <div className="flex items-center gap-3">
                          {section.image ? (
                            <img
                              src={section.image}
                              alt={section.title}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shadow-2xs"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center shadow-sm">
                              {getCategoryIcon(section.title)}
                            </div>
                          )}
                          <div>
                            <h2 className="text-[15px] font-bold text-slate-800 uppercase tracking-wider">
                              {section.title}
                            </h2>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
                          {section.labs.length} Environment{section.labs.length !== 1 ? 's' : ''}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                      {section.labs.map((lab, index) => {
                        const labId = getLabId(lab);
                        const isPopular = section.title.toLowerCase().includes('programming') && index < 2;

                        return (
                          <CatalogueLabCard
                            key={labId || index}
                            lab={lab}
                            isPopular={isPopular}
                            onPurchaseCredit={handlePurchaseCredit}
                            onStartFree={handleStartFreeLab}
                            onDetails={() => setDetailsLab(lab)}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {filteredLabs.length === 0 && !isLoading && (
                <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-white dark:bg-card rounded-2xl border border-dashed border-border/80 space-y-3">
                  <AlertCircle className="h-10 w-10 text-red-400 opacity-75" />
                  <h3 className="text-lg font-bold text-foreground">
                    {selectedCategoryInfo && (categoryCounts.get(selectedCategoryInfo.categoryId) || 0) === 0
                      ? `No labs in ${selectedCategoryInfo.categoryName} yet`
                      : 'No labs found'}
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-md">
                    {selectedCategoryInfo && (categoryCounts.get(selectedCategoryInfo.categoryId) || 0) === 0
                      ? 'This category currently has no labs assigned. Try another category or view all available labs.'
                      : 'No labs matched your active filters or search query.'}
                  </p>
                  {hasAnyActiveFilter && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Filters
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Main>

      <LabDetailsDialog
        lab={detailsLab}
        allLabs={activeLabs}
        completedLabIds={new Set()}
        open={Boolean(detailsLab)}
        onOpenChange={(open) => !open && setDetailsLab(null)}
        onSelectLab={(id) => {
          const next = activeLabs.find((l) => getLabId(l) === id);
          if (next) setDetailsLab(next);
        }}
        onPurchase={() => {
          const lab = detailsLab;
          setDetailsLab(null);
          handlePurchaseCredit(lab);
        }}
        onStart={detailsLab?.isFree ? () => {
          const lab = detailsLab;
          setDetailsLab(null);
          handleStartFreeLab(lab);
        } : undefined}
      />
    </>
  );
}
