// Blocking dialog shown when the backend has ended the open lab session (see useSessionEndWatcher).
// It cannot be dismissed: the lab is gone, so the only ways out are buying tokens or going back.

import { Coins, ArrowLeft, Clock } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { sessionEndCopy, type SessionEndInfo } from './sessionEnd';

interface Props {
  ended: SessionEndInfo | null;
  onTopUp: () => void;
  onBackToLabs: () => void;
  /** The editor keeps the student's code on screen (read-only) behind the dialog. */
  codeStaysVisible?: boolean;
  /** Result of the last save attempt before the editor was locked. */
  saveNote?: string | null;
}

export function LabSessionEndedModal({ ended, onTopUp, onBackToLabs, codeStaysVisible = false, saveNote = null }: Props) {
  if (!ended) return null;
  const copy = sessionEndCopy(ended.kind);
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        className="sm:max-w-md rounded-2xl p-6 gap-0"
        data-testid="lab-session-ended-modal"
      >
        <div className="flex flex-col items-center text-center">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center mb-4 ${
              copy.offerTopUp ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {copy.offerTopUp ? <Coins size={28} /> : <Clock size={28} />}
          </div>
          <DialogTitle className="text-lg font-bold text-slate-900">{copy.title}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-slate-600 leading-relaxed">{copy.message}</DialogDescription>
          {codeStaysVisible && (
            <p className="mt-3 text-xs text-slate-500 leading-relaxed">
              Your code stays on screen (read-only), so you can still copy it.
            </p>
          )}
          {saveNote && <p className="mt-1 text-xs text-slate-500 leading-relaxed">{saveNote}</p>}
        </div>
        <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2.5">
          <Button variant="outline" className="flex-1" onClick={onBackToLabs}>
            <ArrowLeft size={15} />
            Back to labs
          </Button>
          {copy.offerTopUp && (
            <Button className="flex-1 bg-red-600 hover:bg-red-700 text-white" onClick={onTopUp}>
              <Coins size={15} />
              Top up / Buy tokens
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
