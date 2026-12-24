import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Clock, Database, Flame, CreditCard, MonitorPlay, BookOpen, Gift, ArrowRight } from 'lucide-react';
import { Lab } from '../../my-labs/types';
import { LabCatalogRibbon, LabLevelBadge } from '../../my-labs/components/lab-catalog-badges';
import { getVirtualLabRoute } from '@/lib/virtual-labs';

interface CatalogueLabCardProps {
  lab: Lab;
  isPopular?: boolean;
  onPurchaseCredit?: (lab: Lab) => void;
  onDetails?: (labId: string) => void;
  /** FREE labs: Start Lab directly (no purchase). */
  onStartFree?: (lab: Lab) => void;
}

export function CatalogueLabCard({ 
  lab, 
  isPopular, 
  onPurchaseCredit, 
  onDetails,
  onStartFree,
}: CatalogueLabCardProps) {
  const labId = lab.id || lab.labId || lab.LabId || lab.labCode || lab.LabCode || lab._id || '';
  const name = lab.title || lab.name || 'Unnamed Lab';
  const shortDescription = String(lab.description || '').trim();
  const imageUrl = lab.logo || lab.image || lab.icon || null;
  const time = lab.durationMinutes || lab.duration || 60;
  const credits = lab.credits || 0;
  const virtualRoute = getVirtualLabRoute(lab);
  const kind = String((lab as any)?.kind || '').toLowerCase();
  const isBuiltInVirtual = kind === 'physics-virtual' || kind === 'chemistry-virtual' || kind === 'mathematics-virtual';
  const isPhysics = isBuiltInVirtual && virtualRoute === '/student/physics-lab';
  const isChemistry = isBuiltInVirtual && virtualRoute === '/student/chemistry';
  const isMathematics = isBuiltInVirtual && virtualRoute === '/student/math-lab';
  // FREE lab set by the Owner (built-in virtual labs keep their own "Open ... Lab" button).
  const isFree = Boolean(lab.isFree) && !isBuiltInVirtual;
  const primaryAction = () => (isFree ? onStartFree?.(lab) : onPurchaseCredit?.(lab));
  
  return (
    <Card 
      onClick={primaryAction}
      className="group flex flex-col justify-between p-4 sm:p-5 bg-white hover:bg-slate-50/70 transition-all duration-300 border border-slate-200/70 hover:border-red-200 rounded-[20px] cursor-pointer h-full shadow-[0_2px_8px_rgb(0,0,0,0.04)] hover:shadow-[0_10px_25px_rgb(239,68,68,0.12)]"
    >
      <div className="space-y-4">
        {/* Top Row: Logo & Title */}
        <div className="flex items-start gap-3.5">
          <div className="shrink-0 h-[72px] w-[72px] rounded-2xl bg-[#f8fafc] border border-slate-100 flex items-center justify-center p-2.5 transition-transform duration-300 group-hover:scale-105 shadow-sm">
            {imageUrl ? (
              <img src={imageUrl} alt={name} className="max-w-full max-h-full object-contain drop-shadow-sm" />
            ) : (
              <MonitorPlay className="h-7 w-7 text-slate-400" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              {isFree && (
                <Badge className="shrink-0 bg-emerald-500 text-white hover:bg-emerald-500 border-none shadow-sm flex items-center gap-1 font-extrabold tracking-wider px-2 py-0.5 text-[10px] whitespace-nowrap">
                  <Gift className="w-3 h-3" /> FREE
                </Badge>
              )}
              <LabCatalogRibbon lab={lab} />
              <LabLevelBadge lab={lab} />
              {isPopular && (
                <Badge className="shrink-0 bg-red-50 text-red-500 hover:bg-red-100 border-none shadow-sm flex items-center gap-1 font-semibold px-2 py-0.5 text-[10px] whitespace-nowrap">
                  <Flame className="w-3 h-3 fill-red-500 text-red-500" /> Popular
                </Badge>
              )}
            </div>
            <h3 className="text-[14px] sm:text-[15px] font-bold text-slate-900 leading-snug group-hover:text-red-600 transition-colors line-clamp-2">
              {name}
            </h3>
          </div>
        </div>

        {shortDescription && (
          <p className="text-[12px] text-slate-500 line-clamp-2 leading-relaxed" title={shortDescription}>
            {shortDescription}
          </p>
        )}

        {/* Middle Row: Meta Info */}
        <div className="flex items-center justify-between text-[11px] sm:text-[12px] font-medium text-slate-500 bg-slate-50/80 px-3 py-2 rounded-xl border border-slate-100">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" /> 
            <span>Time: {time}m</span>
          </div>
          <div className="w-[1px] h-3 bg-slate-300 shrink-0"></div>
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Database className="w-3.5 h-3.5 text-red-500 shrink-0" /> 
            <span className={isFree ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-700'}>{isBuiltInVirtual ? 'Free Virtual Lab' : isFree ? 'Free Access – No Tokens Required' : `Tokens: ${credits}`}</span>
          </div>
        </div>
      </div>

      {/* Bottom Action: Purchase Credit button */}
      <div className="mt-4 pt-1">
        <Button 
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            primaryAction();
          }}
          className={isFree
            ? "w-full border-2 border-emerald-500/80 text-emerald-700 bg-emerald-50/30 hover:bg-emerald-600 hover:text-white font-bold text-xs sm:text-[13px] h-10 rounded-[12px] transition-all duration-300 flex items-center justify-center gap-2 shadow-none px-3"
            : "w-full border-2 border-red-500/80 text-red-600 bg-red-50/20 hover:bg-red-600 hover:text-white font-bold text-xs sm:text-[13px] h-10 rounded-[12px] transition-all duration-300 flex items-center justify-center gap-2 shadow-none px-3"}
        >
          {isFree ? (
            <>
              <span className="truncate">Start Lab</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </>
          ) : isPhysics || isChemistry || isMathematics ? (
            <>
              <MonitorPlay className="w-4 h-4 shrink-0" />
              <span className="truncate">{isChemistry ? 'Open Chemistry Lab' : isMathematics ? 'Open Mathematics Lab' : 'Open Physics Lab'}</span>
            </>
          ) : (
            <>
              <CreditCard className="w-4 h-4 shrink-0" />
              <span className="truncate">Purchase Tokens</span>
            </>
          )}
        </Button>
        {onDetails && (
          <Button
            type="button"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onDetails(String(labId));
            }}
            className="w-full h-8 mt-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <BookOpen className="w-3.5 h-3.5 mr-1" />
            Read More
          </Button>
        )}
      </div>
    </Card>
  );
}

