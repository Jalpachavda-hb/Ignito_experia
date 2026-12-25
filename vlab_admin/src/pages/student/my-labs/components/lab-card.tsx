import React from 'react';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { PlayCircle, BarChart, FileText, MonitorPlay, CheckCircle2, AlertCircle, ArrowRight, GraduationCap, Sparkles, Zap, BookOpen, Coins, Gift } from 'lucide-react';
import { Lab } from '../types';
import { LabCatalogRibbon, LabLevelBadge } from './lab-catalog-badges';

interface LabCardProps {
  lab: Lab;
  viewMode?: 'grid' | 'list';
  onStart?: (labId: string) => void;
  onResume?: (labId: string) => void;
  onDetails?: (labId: string) => void;
  onStop?: (labId: string) => void;
  onPurchase?: (labId: string) => void;
  activeSession?: any;
  elapsedTime?: string;
  isStarting?: boolean;
  isStopping?: boolean;
  userCredits?: number;
}

const colorThemes = [
  { text: 'text-red-500', bg: 'bg-red-500', border: 'border-red-500', outline: 'border-red-500 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30', progress: '[&>div]:bg-red-500' },
  { text: 'text-blue-600', bg: 'bg-blue-600', border: 'border-blue-600', outline: 'border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30', progress: '[&>div]:bg-blue-600' },
  { text: 'text-purple-500', bg: 'bg-purple-500', border: 'border-purple-500', outline: 'border-purple-500 text-purple-500 hover:bg-purple-50 dark:hover:bg-purple-950/30', progress: '[&>div]:bg-purple-500' },
  { text: 'text-emerald-500', bg: 'bg-emerald-500', border: 'border-emerald-500', outline: 'border-emerald-500 text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30', progress: '[&>div]:bg-emerald-500' },
  { text: 'text-orange-500', bg: 'bg-orange-500', border: 'border-orange-500', outline: 'border-orange-500 text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/30', progress: '[&>div]:bg-orange-500' },
];

const getTheme = (idOrName: string) => {
  let hash = 0;
  for (let i = 0; i < idOrName.length; i++) {
    hash = idOrName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colorThemes[Math.abs(hash) % colorThemes.length];
};

export function LabCard({ lab, viewMode = 'grid', onStart, onResume, onStop, onDetails, onPurchase, activeSession, elapsedTime, isStarting, isStopping, userCredits }: LabCardProps) {
  const labId = lab.id || lab.labId || lab.LabId || lab.labCode || lab.LabCode || lab._id || '';
  const hasActiveSession = !!activeSession;
  const activeRawStatus = String(activeSession?.status || activeSession?.Status || '').toLowerCase();
  const isRunning = activeRawStatus === 'running' || activeRawStatus === 'expiring_soon';
  const isSessionStarting = activeRawStatus === 'starting';
  // Map 'active' or default state so it doesn't display 'Active' or 'Available' badge on idle cards
  const rawStatus = String(lab.status || '').trim().toLowerCase();
  const displayStatus = (rawStatus === 'active' || rawStatus === 'available' || rawStatus === 'not started') ? '' : (lab.status || '');
  const labStatus = isStarting || isSessionStarting ? 'Starting...' : isStopping ? 'Stopping...' : isRunning ? 'Running' : displayStatus;
  const isStatusVisible = Boolean(labStatus && !['available', 'not started', 'active'].includes(labStatus.toLowerCase()));
  const progress = labStatus === 'Completed' ? 100 : (isRunning || isSessionStarting || labStatus === 'In Progress') ? 35 : 0;

  const accessType = lab.accessType || (lab.isUniversity ? 'university' : lab.isPurchased ? 'personal' : null);
  const accessLabel = lab.accessLabel || (accessType === 'university' ? 'University' : accessType === 'personal' ? 'Personal' : null);

  const name = lab.title || lab.name || 'Unnamed Lab';
  // Owner-managed short description only; no placeholder text when it is missing.
  const shortDescription = String(lab.description || '').trim();
  const rawImage = lab.logo || lab.image || lab.icon || null;
  const imageUrl = rawImage ? (rawImage.startsWith('http') || rawImage.startsWith('data:') || rawImage.startsWith('/') ? rawImage : `/${rawImage}`) : null;
  const theme = getTheme(labId || name);

  const displayTokens = (lab.remainingTokens !== undefined && Number(lab.remainingTokens) > 0)
    ? Number(lab.remainingTokens)
    : ((lab.tokens !== undefined && Number(lab.tokens) > 0)
      ? Number(lab.tokens)
      : ((lab.availableTokens !== undefined && Number(lab.availableTokens) > 0)
        ? Number(lab.availableTokens)
        : 0));
  const hasTokens = displayTokens > 0;
  // FREE lab (Owner setting, from the backend): no tokens, no purchase, Start Lab directly.
  const isFree = Boolean(lab.isFree);
  const canStart = isFree || hasTokens;

  // List View Layout
  if (viewMode === 'list') {
    return (
      <Card className="flex flex-col sm:flex-row overflow-hidden transition-all duration-300 hover:shadow-lg border-border/60 hover:border-slate-300 group rounded-2xl relative">
        <div className="w-full sm:w-64 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-center border-b sm:border-b-0 sm:border-r border-border/40 shrink-0 relative overflow-hidden p-6">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(0,0,0,0.02)_100%)] dark:bg-[radial-gradient(circle_at_center,transparent_0%,rgba(255,255,255,0.02)_100%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#f1f5f9_1px,transparent_1px),linear-gradient(to_bottom,#f1f5f9_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:20px_20px] opacity-40" />

          {/* Access Type Badge (University / Personal) */}
          {accessLabel && (
            <div className="absolute top-3 left-3 z-10">
              <div className={`px-2.5 py-1 rounded-full shadow-xs border flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider ${
                accessType === 'university' 
                  ? 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                  : 'bg-purple-50 text-purple-700 border-purple-200/80 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
              }`}>
                {accessType === 'university' ? (
                  <GraduationCap className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Sparkles className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                )}
                <span>{accessLabel}</span>
              </div>
            </div>
          )}

          {imageUrl ? (
            <img src={imageUrl} alt={name} className="relative z-10 w-full h-full object-contain drop-shadow-sm transition-transform duration-500 group-hover:scale-105" />
          ) : (
            <div className="relative z-10 h-16 w-16 rounded-2xl bg-white dark:bg-slate-800 shadow-sm border border-slate-100 dark:border-slate-700 flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
              <MonitorPlay className={`h-8 w-8 ${theme.text}`} />
            </div>
          )}
          {isStatusVisible && (
            <div className="absolute top-3 right-3 sm:hidden z-10">
              <div className="bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-full shadow-sm border border-slate-100 dark:border-slate-800 flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                <div className={`w-1.5 h-1.5 rounded-full ${theme.bg}`}></div>
                {labStatus}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 flex flex-col justify-between p-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <p className={`text-xs font-bold uppercase tracking-wider ${theme.text}`}>{lab.category || 'General Lab'}</p>
                <LabLevelBadge lab={lab} />
                <LabCatalogRibbon lab={lab} />
                {accessLabel && (
                  <Badge variant="outline" className={`hidden sm:inline-flex text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                    accessType === 'university' 
                      ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300' 
                      : 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300'
                  }`}>
                    {accessType === 'university' ? <GraduationCap className="w-2.5 h-2.5 mr-1" /> : <Sparkles className="w-2.5 h-2.5 mr-1" />}
                    {accessLabel}
                  </Badge>
                )}
                {isFree ? (
                  <Badge variant="outline" className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500 text-white border-emerald-600 dark:bg-emerald-600">
                    <Gift className="w-2.5 h-2.5 mr-1" />
                    FREE ACCESS • No Tokens Required
                  </Badge>
                ) : hasTokens ? (
                  <Badge variant="outline" className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Zap className="w-2.5 h-2.5 mr-1 text-emerald-600 fill-emerald-500" />
                    {displayTokens} Tokens • {displayTokens} Mins Runtime
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300">
                    <Coins className="w-2.5 h-2.5 mr-1 text-amber-600" />
                    Tokens Required
                  </Badge>
                )}
              </div>
              {(lab.courseName || lab.courseCode) && (
                <div className="mb-2.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-900/80 px-2.5 py-1 rounded-md border border-slate-200/60 dark:border-slate-800/60 w-fit max-w-full">
                  <BookOpen className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  <span className="truncate font-semibold text-slate-700 dark:text-slate-200 text-[11px]" title={lab.courseName || ''}>
                    {lab.courseName || 'Course'}
                  </span>
                  {lab.courseCode && (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono shrink-0">
                      • {lab.courseCode}
                    </span>
                  )}
                </div>
              )}
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">{name}</h3>
              {shortDescription && (
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 line-clamp-2" title={shortDescription}>
                  {shortDescription}
                </p>
              )}
            </div>
            {isStatusVisible && (
              <div className="hidden sm:block">
                <div className="bg-white dark:bg-slate-900 px-3 py-1.5 rounded-full shadow-sm border border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <div className={`w-2 h-2 rounded-full ${theme.bg}`}></div>
                  {labStatus}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="w-full sm:w-64 p-6 border-t sm:border-t-0 sm:border-l border-border/40 flex flex-col justify-center bg-slate-50/50 dark:bg-slate-900/20 shrink-0">
          {labStatus === 'In Progress' && (
            <div className="mb-5 w-full">
              <div className="flex justify-between text-xs mb-2 text-slate-500">
                <span className="font-semibold uppercase tracking-wider">Progress</span>
                <span className="font-bold text-slate-700 dark:text-slate-300">{progress}%</span>
              </div>
              <Progress value={progress} className={`h-2 bg-slate-200 dark:bg-slate-800 ${theme.progress}`} />
            </div>
          )}

          <div className="flex flex-col gap-3 mt-auto w-full">
            {hasActiveSession ? (
              <>
                <Button onClick={() => onResume?.(lab.id)} className={`w-full ${theme.bg} text-white shadow-sm hover:opacity-90`}>Go To Lab</Button>
                <Button onClick={() => onStop?.(lab.id)} variant="outline" className={`w-full text-red-500 border-red-200 hover:bg-red-50`} disabled={isStopping}>
                  {isStopping ? 'Stopping...' : 'Stop Lab'}
                </Button>
              </>
            ) : labStatus === 'Completed' ? (
              <Button onClick={() => onDetails?.(lab.id)} variant="outline" className="w-full border-slate-300">View History</Button>
            ) : !canStart ? (
              <Button
                onClick={() => (onPurchase ? onPurchase(lab.id) : onStart?.(lab.id))}
                variant="outline"
                className="w-full h-10 rounded-xl font-semibold border-2 border-red-500/80 text-red-600 dark:text-red-400 bg-red-50/20 dark:bg-red-950/20 hover:bg-red-600 hover:text-white dark:hover:bg-red-600 dark:hover:text-white flex items-center justify-center gap-2 shadow-none transition-all duration-200"
              >
                <Coins className="w-4 h-4" />
                Purchase Tokens
              </Button>
            ) : (
              <Button
                onClick={() => onStart?.(lab.id)}
                variant="outline"
                disabled={isStarting}
                className={`w-full flex items-center justify-center gap-2 bg-transparent ${theme.outline}`}
              >
                {isStarting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Starting...
                  </>
                ) : (
                  <>
                    Start Lab
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
            )}
            <Button onClick={() => onDetails?.(labId)} variant="ghost" className="w-full text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white">
              <BookOpen className="w-3.5 h-3.5 mr-1" />
              Read More
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  // Grid View Layout (Default)
  return (
    <Card className="flex flex-col h-full overflow-hidden transition-all duration-300 hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] dark:hover:shadow-[0_8px_30px_rgb(0,0,0,0.3)] hover:-translate-y-1 border-slate-200/60 dark:border-slate-800 group rounded-[20px] bg-white dark:bg-slate-950 relative">
      <CardHeader className="p-0 relative h-[180px] flex items-center justify-center overflow-hidden shrink-0">
        {/* Subtle background patterns */}
        <div className="absolute inset-0 bg-[#f8fafc] dark:bg-slate-900/50" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(0,0,0,0.01)_100%)] dark:bg-[radial-gradient(circle_at_center,transparent_0%,rgba(255,255,255,0.02)_100%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#f1f5f9_1px,transparent_1px),linear-gradient(to_bottom,#f1f5f9_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:16px_16px] opacity-70" />

        {/* Abstract decorative shapes */}
        <div className="absolute -top-12 -left-12 w-32 h-32 bg-red-100/40 dark:bg-red-900/20 rounded-full blur-3xl opacity-50 transition-opacity duration-500 group-hover:opacity-80" />
        <div className="absolute top-10 -right-10 w-24 h-24 bg-blue-100/40 dark:bg-blue-900/20 rounded-full blur-2xl opacity-50 transition-opacity duration-500 group-hover:opacity-80" />

        {/* Top Badges Row: Flex container to prevent collision or overlap on any screen size */}
        <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-1.5 pointer-events-none">
          {accessLabel ? (
            <div className="pointer-events-auto shrink-0 max-w-[48%]">
              <div
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shadow-xs border flex items-center gap-1 sm:gap-1.5 text-[10px] font-extrabold tracking-wider truncate ${
                  accessType === 'university' 
                    ? 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800' 
                    : 'bg-purple-50 text-purple-700 border-purple-200/80 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
                }`}
                title={accessLabel}
              >
                {accessType === 'university' ? (
                  <GraduationCap className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                ) : (
                  <Sparkles className="w-3 h-3 text-purple-600 dark:text-purple-400 shrink-0" />
                )}
                <span className="truncate">{accessLabel}</span>
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="pointer-events-auto shrink-0 max-w-[52%] flex justify-end">
            {isStatusVisible ? (
              <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shadow-xs border border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 text-[10px] font-bold text-slate-700 dark:text-slate-300 truncate">
                <div className={`w-1.5 h-1.5 rounded-full ${theme.bg} shrink-0`}></div>
                <span className="truncate">{labStatus}</span>
              </div>
            ) : isFree ? (
              <div className="bg-emerald-500 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shadow-xs border border-emerald-600 flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-white truncate">
                <Gift className="w-3 h-3 shrink-0" />
                <span className="truncate">FREE</span>
              </div>
            ) : hasTokens ? (
              <div className="bg-emerald-500/15 backdrop-blur-sm px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shadow-xs border border-emerald-500/30 flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 truncate">
                <Zap className="w-3 h-3 text-emerald-600 dark:text-emerald-400 fill-emerald-500 shrink-0" />
                <span className="truncate">{`${displayTokens} Tokens`}</span>
              </div>
            ) : (
              <div className="bg-amber-500/15 backdrop-blur-sm px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shadow-xs border border-amber-500/30 flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 truncate">
                <Coins className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="truncate">Tokens Required</span>
              </div>
            )}
          </div>
        </div>

        {imageUrl ? (
          <div className="relative z-1 w-full h-full pt-10 pb-4 px-6 flex items-center justify-center">
            <img src={imageUrl} alt={name} className="max-w-[96px] max-h-[96px] sm:max-w-[104px] sm:max-h-[104px] object-contain drop-shadow-md transition-transform duration-500 group-hover:scale-110" />
          </div>
        ) : (
          <div className="relative z-1 mt-6 h-18 w-18 rounded-2xl bg-white dark:bg-slate-800 shadow-[0_4px_20px_rgb(0,0,0,0.05)] dark:shadow-[0_4px_20px_rgb(0,0,0,0.3)] border border-slate-100/50 dark:border-slate-700/50 flex items-center justify-center transition-transform duration-500 group-hover:scale-110 group-hover:-translate-y-1">
            <MonitorPlay className={`h-9 w-9 ${theme.text}`} />
          </div>
        )}
      </CardHeader>

      <CardContent className="px-5 pt-5 pb-0 flex-1 flex flex-col relative z-20 bg-white dark:bg-slate-950">
        {(lab.courseName || lab.courseCode) && (
          <div className="mb-2.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-900/80 px-2.5 py-1 rounded-md border border-slate-200/60 dark:border-slate-800/60 w-fit max-w-full">
            <BookOpen className="w-3.5 h-3.5 text-red-500 shrink-0" />
            <span className="truncate font-semibold text-slate-700 dark:text-slate-200 text-[11px]" title={lab.courseName || ''}>
              {lab.courseName || 'Course'}
            </span>
            {lab.courseCode && (
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono shrink-0">
                • {lab.courseCode}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
          <p className={`text-[10px] font-bold uppercase tracking-[0.15em] ${theme.text}`}>
            {lab.category || 'General Lab'}
          </p>
          <LabLevelBadge lab={lab} />
          <LabCatalogRibbon lab={lab} />
        </div>
        <h3 className="text-[17px] font-bold text-slate-900 dark:text-white leading-snug mb-2 line-clamp-2" title={name}>
          {name}
        </h3>

        {shortDescription ? (
          <p className="text-[13px] text-slate-500 dark:text-slate-400 line-clamp-2 mb-4 leading-relaxed" title={shortDescription}>
            {shortDescription}
          </p>
        ) : (
          <div className="mb-2" />
        )}

        {!isRunning && isFree && (
          <div className="mt-auto mb-3 flex flex-wrap items-center justify-between gap-1.5 text-xs py-2 px-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 text-[11px] sm:text-xs">
              <Gift className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Free Access</span>
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              No Tokens Required
            </span>
          </div>
        )}

        {!isRunning && !isFree && hasTokens && (
          <div className="mt-auto mb-3 flex flex-wrap items-center justify-between gap-1.5 text-xs py-2 px-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 text-[11px] sm:text-xs">
              <Zap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 fill-emerald-500 shrink-0" />
              <span>{displayTokens} Tokens</span>
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              {displayTokens} Mins Runtime
            </span>
          </div>
        )}

        {!isRunning && !isFree && !hasTokens && (
          <div className="mt-auto mb-3 flex flex-wrap items-center justify-between gap-1.5 text-xs py-2 px-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60">
            <span className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5 text-[11px] sm:text-xs">
              <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>0 Tokens Available</span>
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              Purchase Required
            </span>
          </div>
        )}

        {isRunning && (
          <div className="mt-auto mb-2 w-full">
            <div className="flex justify-between text-[10px] mb-1.5">
              <span className="font-semibold uppercase text-slate-400 tracking-wider">Time Remaining</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{elapsedTime || '0:00'}</span>
            </div>
            <Progress value={100} className={`h-1.5 bg-slate-100 dark:bg-slate-800 [&>div]:bg-emerald-500`} />
          </div>
        )}

        {!hasActiveSession && (labStatus === 'In Progress') && (
          <div className="mt-auto mb-2 w-full">
            <div className="flex justify-between text-[10px] mb-1.5">
              <span className="font-semibold uppercase text-slate-400 tracking-wider">Progress</span>
              <span className="font-bold text-slate-700 dark:text-slate-300">{progress}%</span>
            </div>
            <Progress value={progress} className={`h-1.5 bg-slate-100 dark:bg-slate-800 ${theme.progress}`} />
          </div>
        )}
      </CardContent>

      <CardFooter className="p-5 pt-4 bg-white dark:bg-slate-950 flex flex-col gap-3">
        {hasActiveSession ? (
          <>
            <Button onClick={() => onResume?.(labId)} className={`w-full h-11 rounded-[10px] font-semibold shadow-[0_4px_14px_0_rgb(0,0,0,0.1)] text-white ${theme.bg} hover:opacity-90 transition-all duration-200`}>
              Go To Lab
            </Button>
            <Button onClick={() => onStop?.(labId)} variant="outline" className={`w-full h-11 rounded-[10px] font-semibold border-red-200 text-red-500 hover:bg-red-50 transition-all duration-200`} disabled={isStopping}>
              {isStopping ? 'Stopping...' : 'Stop Lab'}
            </Button>
          </>
        ) : labStatus === 'Completed' ? (
          <div className="w-full flex gap-3">
            <Button onClick={() => onStart?.(labId)} variant="outline" className="flex-1 h-11 rounded-[10px] bg-transparent border-slate-200 dark:border-slate-700" disabled={isStarting}>Restart</Button>
            <Button onClick={() => onDetails?.(labId)} className="flex-1 h-11 rounded-[10px] bg-slate-900 dark:bg-white dark:text-slate-900 hover:bg-slate-800">History</Button>
          </div>
        ) : !canStart ? (
          <Button
            onClick={() => (onPurchase ? onPurchase(labId) : onStart?.(labId))}
            variant="outline"
            className="w-full h-11 rounded-[10px] font-semibold border-2 border-red-500/80 text-red-600 dark:text-red-400 bg-red-50/20 dark:bg-red-950/20 hover:bg-red-600 hover:text-white dark:hover:bg-red-600 dark:hover:text-white shadow-none flex items-center justify-center gap-2 transition-all duration-200"
          >
            <Coins className="w-4 h-4" />
            Purchase Tokens
          </Button>
        ) : (
          <Button
            onClick={() => onStart?.(labId)}
            variant="outline"
            disabled={isStarting}
            className={`w-full h-11 rounded-[10px] border-[1.5px] flex items-center justify-center gap-2 transition-all duration-200 font-semibold bg-transparent ${theme.outline}`}
          >
            {isStarting ? (
              <>
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                Starting...
              </>
            ) : (
              <>
                Start Lab
                <ArrowRight className="w-4 h-4 text-current" />
              </>
            )}
          </Button>
        )}
        {onDetails && (
          <Button
            type="button"
            onClick={() => onDetails(labId)}
            variant="ghost"
            className="w-full h-8 -mt-1 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <BookOpen className="w-3.5 h-3.5 mr-1" />
            Read More
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
