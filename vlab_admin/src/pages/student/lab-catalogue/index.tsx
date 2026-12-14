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
  Cpu, Cloud, Globe, BarChart3, Shield, Smartphone
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useNavigate } from '@tanstack/react-router';

export default function LabCatalogue() {
  const { labs, levels, isLoading, error, loadLabs } = useLabStore();
  const navigate = useNavigate();
  const [detailsLab, setDetailsLab] = useState<(typeof labs)[number] | null>(null);
  const [filters, setFilters] = useState<LabCatalogFilterState>(EMPTY_CATALOG_FILTERS);

  useEffect(() => {
    loadLabs();
  }, [loadLabs]);

  const activeLabs = useMemo(
    () => labs.filter((l) => String(l.catalogStatus || '').toLowerCase() !== 'retired'),
    [labs]
  );

  const filteredLabs = useMemo(
    () => applyCatalogFilters(labs, filters),
    [labs, filters]
  );

  // Group filtered labs dynamically by category so new catalog categories appear cleanly
  const categorizedLabs = useMemo(() => {
    const groups: Record<string, typeof labs> = {};
    filteredLabs.forEach((lab) => {
      const cat = String(lab.category || 'Other Specialties').trim() || 'Other Specialties';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(lab);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredLabs]);

  const getCategoryIcon = (category: string) => {
    const cat = category.toLowerCase();
    if (cat.includes('programming')) return <Code2 className="w-4 h-4 text-white" />;
    if (cat.includes('web')) return <Globe className="w-4 h-4 text-white" />;
    if (cat.includes('mobile')) return <Smartphone className="w-4 h-4 text-white" />;
    if (cat.includes('linux') || cat.includes('open source') || cat.includes('shell')) return <TerminalSquare className="w-4 h-4 text-white" />;
    if (cat.includes('database') || cat.includes('sql') || cat.includes('dbms')) return <Database className="w-4 h-4 text-white" />;
    if (cat.includes('.net') || cat.includes('software')) return <Server className="w-4 h-4 text-white" />;
    if (cat.includes('ai') || cat.includes('ml')) return <Cpu className="w-4 h-4 text-white" />;
    if (cat.includes('data') || cat.includes('math') || cat.includes('stat')) return <BarChart3 className="w-4 h-4 text-white" />;
    if (cat.includes('devops') || cat.includes('cloud') || cat.includes('aws')) return <Cloud className="w-4 h-4 text-white" />;
    if (cat.includes('cyber') || cat.includes('security')) return <Shield className="w-4 h-4 text-white" />;
    return <LayoutGrid className="w-4 h-4 text-white" />;
  };

  const getLabId = (lab: any) => lab?.id || lab?.labId || lab?.LabId || lab?.labCode || lab?.LabCode || lab?._id || '';

  const handlePurchaseCredit = (_lab?: any) => {
    navigate({ to: '/student/credit-wallet' });
  };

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
                  Explore our hands-on virtual labs. Select session blocks and launch your workspace with tokens.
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

          {error && (
            <Alert variant="destructive" className="bg-red-50 border-red-200 text-red-800">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {isLoading && labs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-red-500 mb-4" />
              <p className="text-muted-foreground font-medium">Loading catalogue...</p>
            </div>
          ) : (
            <div className="space-y-12 pb-12">
              {activeLabs.length > 0 && (
                <LabCatalogFilters
                  labs={activeLabs}
                  levels={levels}
                  value={filters}
                  onChange={setFilters}
                />
              )}

              {categorizedLabs.map(([category, categoryLabs]) => (
                <div key={category} className="space-y-6">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center shadow-sm">
                        {getCategoryIcon(category)}
                      </div>
                      <h2 className="text-[15px] font-bold text-slate-800 uppercase tracking-wider">
                        {category}
                      </h2>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
                      {categoryLabs.length} Environment{categoryLabs.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                    {categoryLabs.map((lab, index) => {
                      const labId = getLabId(lab);
                      const isPopular = category.toLowerCase().includes('programming') && index < 2;

                      return (
                        <CatalogueLabCard
                          key={labId || index}
                          lab={lab}
                          isPopular={isPopular}
                          onPurchaseCredit={handlePurchaseCredit}
                          onDetails={() => setDetailsLab(lab)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}

              {filteredLabs.length === 0 && !isLoading && (
                <div className="flex flex-col items-center justify-center py-16 bg-white dark:bg-card rounded-xl border border-dashed border-border/60">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-4 opacity-50" />
                  <h3 className="text-lg font-bold text-foreground">No labs found</h3>
                  <p className="text-muted-foreground">Try clearing your filters or check back later.</p>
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
      />
    </>
  );
}


