import { create } from 'zustand';
import { fetchUserActiveSession, startLabSession, extendLabSession, stopLabSession, fetchLabSessionStatus, waitForLabSessionReady, LabSession, type LabStatus } from '../services/labService';
import { saveLabActivity, markLabCompleted } from '../Utils/labActivityTracker';
import { useAuthStore } from './auth-store';
import { useLabStore } from './labStore';
import { useTransactionStore } from './transactionStore';
import { useLabCreditUsageStore } from './labCreditUsageStore';
import { useLabTokenStore } from './labTokenStore';
import { registerLogoutCleanup } from '@/lib/client-session-cleanup';

interface LabSessionStore {
  activeSession: LabSession | null;
  startingLabId: string | null;
  stoppingLabId: string | null;
  extendingSessionId: string | null;
  elapsedTime: string | null;
  remainingSeconds: number | null;
  showWarningModal: boolean;
  warningAcknowledged: boolean;
  showExtensionModal: boolean;
  showExpiredModal: boolean;
  startError: string | null;
  stopError: string | null;
  extendError: string | null;

  // Actions
  loadActiveSession: (userId?: string) => Promise<void>;
  startLab: (labId: string, sessionBlocks?: number, dotnetSubtype?: string, academicCtx?: any, userCredits?: number) => Promise<LabSession | null>;
  extendLab: (sessionBlocks?: number) => Promise<boolean>;
  stopLab: (sessionId?: string, labId?: string) => Promise<void>;
  stopActiveSession: () => Promise<void>;
  setElapsedTime: (time: string | null) => void;
  setShowWarningModal: (show: boolean) => void;
  setWarningAcknowledged: (ack: boolean) => void;
  setShowExtensionModal: (show: boolean) => void;
  setShowExpiredModal: (show: boolean) => void;
  clearSession: () => void;
  /** The backend ended this session (tokens exhausted, idle, container gone): stop counting. */
  markSessionEnded: (sessionId: string, status?: LabStatus) => void;
  clearStartError: () => void;
  setActiveSession: (session: LabSession | null) => void;
}

let timerInterval: ReturnType<typeof setInterval> | null = null;
let syncInterval: ReturnType<typeof setInterval> | null = null;

const startCountdownTimer = (get: any, set: any) => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
  }

  const tick = () => {
    const currentSession = get().activeSession;
    if (!currentSession) {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
      return;
    }

    const isStarting = ['starting', 'STARTING'].includes(currentSession.status);
    const isRunning = ['running', 'expiring_soon', 'RUNNING', 'EXPIRING_SOON'].includes(currentSession.status);

    if (isStarting) {
      // Container is still provisioning - do not count down time or deduct tokens
      const totalMinutes = Number(currentSession.allocatedDurationMinutes || currentSession.allocatedCredits || 80);
      set({ 
        elapsedTime: `${totalMinutes}:00`, 
        remainingSeconds: totalMinutes * 60, 
        showWarningModal: false 
      });
      return;
    }

    if (isRunning) {
      let isExpired = false;
      let displayStr = '0:00';
      let secsRemaining = 0;

      if (currentSession.expiresAt) {
        const expiresMs = new Date(currentSession.expiresAt).getTime();
        const remainingMs = expiresMs - Date.now();
        if (remainingMs <= 0) {
          isExpired = true;
        } else {
          secsRemaining = Math.floor(remainingMs / 1000);
          const mins = Math.floor(secsRemaining / 60);
          const secs = secsRemaining % 60;
          displayStr = `${mins}:${secs.toString().padStart(2, '0')}`;
        }
      }

      if (isExpired) {
        if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
        if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
        set({ elapsedTime: 'Expired', remainingSeconds: 0, showExpiredModal: true, showWarningModal: false });
      } else {
        set({ elapsedTime: displayStr, remainingSeconds: secsRemaining });

        // Trigger 10-minute warning modal when 10 minutes (600s) remain and warning not yet acknowledged
        if (secsRemaining <= 600 && secsRemaining > 0 && !get().warningAcknowledged && !get().showWarningModal) {
          set({ showWarningModal: true });
        }
      }
    } else {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
    }
  };

  tick();
  timerInterval = setInterval(tick, 1000);

  // Periodic synchronization with backend server every 30 seconds
  syncInterval = setInterval(async () => {
    // Don't poll from background tabs; the next visible tick catches up.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const current = get().activeSession;
    if (current?.sessionId) {
      try {
        const latest = await fetchLabSessionStatus(current.sessionId);
        const latestStatus = String(latest?.status || (latest as any)?.Status || '').toLowerCase();
        if (latest && ['stopping', 'stopped', 'completed', 'expired', 'failed'].includes(latestStatus)) {
          set({
            activeSession: null,
            elapsedTime: null,
            remainingSeconds: null
          });
          if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
          if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
        } else if (latest && latest.expiresAt) {
          set({
            activeSession: {
              ...current,
              status: latest.status || current.status,
              expiresAt: latest.expiresAt,
              remainingSeconds: latest.remainingSeconds ?? current.remainingSeconds
            }
          });
        }
        // Dynamically sync remaining lab token balance
        useLabTokenStore.getState().fetchStudentLabTokens();
      } catch (err) {
        console.warn("[labSessionStore] Server sync warning:", err);
      }
    }
  }, 30000);
};

export const useLabSessionStore = create<LabSessionStore>((set, get) => ({
  activeSession: null,
  startingLabId: null,
  stoppingLabId: null,
  extendingSessionId: null,
  elapsedTime: null,
  remainingSeconds: null,
  showWarningModal: false,
  warningAcknowledged: false,
  showExtensionModal: false,
  showExpiredModal: false,
  startError: null,
  stopError: null,
  extendError: null,

  loadActiveSession: async (userId?: string) => {
    try {
      const authUser = useAuthStore.getState()?.auth?.user;
      const targetUserId = userId || authUser?.userId || authUser?.email || '';
      const response = await fetchUserActiveSession(targetUserId);
      const session = response.session || response.activeSession || null;

      const rawStatus = String(session?.status || (session as any)?.Status || '').toLowerCase();
      const isSessionActive = session && ['running', 'starting', 'expiring_soon'].includes(rawStatus);
      const activeSessionToSet = isSessionActive ? session : null;

      set({ activeSession: activeSessionToSet });
      if (!activeSessionToSet && get().startError?.includes('active lab session')) {
        set({ startError: null });
      }
      get().setElapsedTime(null);

      if (activeSessionToSet && ['running', 'starting', 'expiring_soon', 'RUNNING', 'STARTING', 'EXPIRING_SOON'].includes(activeSessionToSet.status)) {
        startCountdownTimer(get, set);
        const labs = useLabStore.getState()?.labs || [];
        const matchedLab = labs.find((l: any) => (l.id || l.labId || l.LabId || l.labCode || l._id) === activeSessionToSet.labId);
        saveLabActivity(String(targetUserId), {
          id: activeSessionToSet.labId,
          labName: matchedLab?.title || matchedLab?.name || activeSessionToSet.labId,
          status: 'In Progress',
          creditsUsed: activeSessionToSet.allocatedCredits || matchedLab?.credits || 40,
          completionPercentage: 50,
          lastAccessed: activeSessionToSet.startedAt || new Date().toISOString()
        });
      } else {
        if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
        if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
      }
    } catch (err) {
      console.error('Failed to load active session:', err);
    }
  },

  startLab: async (labId: string, sessionBlocks: number = 1, dotnetSubtype?: string, academicCtx?: any, userCredits?: number) => {
    set({ startingLabId: labId, startError: null });
    try {
      const idempotencyKey = `START-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const cleanLId = String(labId || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
      const defaultCred = cleanLId.includes('dbms') ? 90 : (cleanLId.includes('dotnet') ? 80 : 60);
      const practicalCredit = typeof userCredits === 'number' && userCredits > 0 ? userCredits : (academicCtx?.practicalCredit || defaultCred);
      const startResponse = await startLabSession({
        labId,
        sessionBlocks,
        dotnetSubtype,
        idempotencyKey,
        userCredits,
        practicalCredit,
        academicCtx,
      });
      if (!startResponse.sessionId) throw new Error(startResponse.message || 'No session id returned from server');

      const initialSession: LabSession = {
        sessionId: startResponse.sessionId,
        labId,
        userId: '',
        status: startResponse.status || 'starting',
        expiresAt: startResponse.expiresAt,
        startedAt: startResponse.startedAt,
        allocatedCredits: startResponse.allocatedCredits,
        allocatedDurationMinutes: startResponse.allocatedDurationMinutes,
        dotnetSubtype: startResponse.dotnetSubtype || dotnetSubtype
      };

      set({ activeSession: initialSession, startingLabId: null, warningAcknowledged: false, showWarningModal: false });

      const authUser = useAuthStore.getState()?.auth?.user;
      const uId = authUser?.userId || authUser?.email || '';
      const labs = useLabStore.getState()?.labs || [];
      const matchedLab = labs.find((l: any) => (l.id || l.labId || l.LabId || l.labCode || l._id) === labId);

      saveLabActivity(String(uId), {
        id: labId,
        labName: matchedLab?.title || matchedLab?.name || (dotnetSubtype ? `.NET ${dotnetSubtype.toUpperCase()} Lab` : labId),
        status: 'In Progress',
        creditsUsed: startResponse.allocatedCredits || matchedLab?.credits || 40,
        completionPercentage: 50,
        lastAccessed: new Date().toISOString()
      });

      startCountdownTimer(get, set);
      useLabTokenStore.getState().fetchStudentLabTokens();

      // Poll in background until ready
      waitForLabSessionReady(startResponse.sessionId)
        .then((readySession) => {
          set({ activeSession: { ...get().activeSession, ...readySession } });
        })
        .catch((err) => {
          console.warn('Background lab session readiness check warning:', err?.message);
        });

      return initialSession;
    } catch (err: any) {
      set({ startingLabId: null, startError: err?.message || 'Failed to start lab' });
      return null;
    }
  },

  extendLab: async (sessionBlocks: number = 1) => {
    const currentSession = get().activeSession;
    if (!currentSession?.sessionId) return false;
    set({ extendingSessionId: currentSession.sessionId, extendError: null });

    try {
      const idempotencyKey = `EXTEND-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const res = await extendLabSession(currentSession.sessionId, { sessionBlocks, idempotencyKey });
      if (res && res.expiresAt) {
        set({
          activeSession: {
            ...currentSession,
            expiresAt: res.expiresAt,
            allocatedCredits: res.allocatedCredits || currentSession.allocatedCredits,
            allocatedDurationMinutes: res.allocatedDurationMinutes || currentSession.allocatedDurationMinutes,
            status: 'running'
          },
          extendingSessionId: null,
          showExtensionModal: false,
          showWarningModal: false,
          warningAcknowledged: true
        });
        startCountdownTimer(get, set);
        return true;
      }
      throw new Error(res?.message || 'Extension failed');
    } catch (err: any) {
      set({ extendingSessionId: null, extendError: err?.message || 'Failed to extend lab session' });
      return false;
    }
  },

  stopLab: async (sessionId?: string, labId?: string) => {
    const session = useLabSessionStore.getState().activeSession;
    const targetSessionId = sessionId || session?.sessionId || 'active';
    const targetLabId = labId || session?.labId || '';
    set({ stoppingLabId: targetLabId, stopError: null });
    try {
      let calculatedMinutes = 0;
      if (session?.startedAt && ['running', 'RUNNING', 'expiring_soon', 'EXPIRING_SOON'].includes(session?.status)) {
        const startMs = new Date(session.startedAt).getTime();
        const elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
        const fullMins = Math.floor(elapsedSec / 60);
        const remSec = elapsedSec % 60;
        // 30-second rule: >= 30 seconds used into this minute cuts a token; < 30 seconds used preserves the token
        calculatedMinutes = remSec >= 30 ? fullMins + 1 : fullMins;
      }

      const stopRes = await stopLabSession(targetSessionId);
      const authUser = useAuthStore.getState()?.auth?.user;
      const uId = (authUser?.email || authUser?.userId || '').toString().trim().toLowerCase();

      const actualMinutes = Number(
        stopRes?.actualMinutesUsed ?? 
        stopRes?.finalCreditsConsumed ?? 
        stopRes?.finalizedBilling?.totalTokensCharged ?? 
        calculatedMinutes
      );
      // 1 minute = 1 token/credit cut
      const creditsConsumed = Number(
        stopRes?.finalCreditsConsumed ?? 
        stopRes?.creditsConsumed ?? 
        stopRes?.finalizedBilling?.totalTokensCharged ?? 
        actualMinutes
      );

      const labs = useLabStore.getState()?.labs || [];
      const matchedLab = labs.find((l: any) => (l.id || l.labId || l.LabId || l.labCode || l._id) === targetLabId);
      let labName = matchedLab?.title || matchedLab?.name;
      if (!labName) {
        const lowerId = String(targetLabId).toLowerCase();
        if (lowerId.includes('linux')) labName = 'Linux Administration Lab';
        else if (lowerId.includes('python')) labName = 'Python Programming Lab';
        else if (lowerId.includes('java')) labName = 'Java Development Lab';
        else if (lowerId.includes('android')) labName = 'Android Application Lab';
        else if (lowerId.includes('dotnet')) labName = '.NET Technologies Lab';
        else labName = 'Virtual Lab';
      }

      if (targetLabId) {
        markLabCompleted(uId, targetLabId);
        saveLabActivity(uId, {
          id: targetLabId,
          labName,
          status: 'Completed',
          creditsUsed: creditsConsumed,
          completionPercentage: 100,
          lastAccessed: new Date().toISOString()
        });
      }

      // Record consumed practice credits into dedicated labCreditUsageStore
      if (creditsConsumed > 0) {
        useLabCreditUsageStore.getState().addUsageRecord({
          sessionId: targetSessionId,
          labId: targetLabId,
          labName,
          creditsConsumed,
          minutesUsed: actualMinutes,
          studentEmail: authUser?.email || '',
          studentName: authUser?.fullName || authUser?.name || 'Student User',
          status: 'Completed',
        });
      }

      if (typeof stopRes?.newWalletBalance === 'number') {
        useAuthStore.getState().auth.updateUser({ credits: stopRes.newWalletBalance });
      }

      // Synchronize latest lab tokens and transactions after stop
      try {
        useLabTokenStore.getState().fetchStudentLabTokens();
        useTransactionStore.getState().fetchTransactions();
      } catch (e) {}

      set({
        activeSession: null,
        elapsedTime: null,
        remainingSeconds: null,
        stoppingLabId: null,
        showWarningModal: false,
        showExtensionModal: false,
        showExpiredModal: false,
        warningAcknowledged: false,
        startError: null,
        stopError: null
      });

      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
    } catch (err: any) {
      const errMsg = (err?.message || '').toLowerCase();
      if (errMsg.includes('not found') || errMsg.includes('already') || errMsg.includes('no active') || errMsg.includes('not own')) {
        set({
          activeSession: null,
          elapsedTime: null,
          remainingSeconds: null,
          stoppingLabId: null,
          startError: null,
          stopError: null
        });
        if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
        if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
        return;
      }
      set({ stoppingLabId: null, stopError: err?.message || 'Failed to stop lab' });
      throw err;
    }
  },

  stopActiveSession: async () => {
    const session = get().activeSession;
    return get().stopLab(session?.sessionId || 'active', session?.labId || '');
  },

  setElapsedTime: (time: string | null) => set({ elapsedTime: time }),
  setShowWarningModal: (show: boolean) => set({ showWarningModal: show }),
  setWarningAcknowledged: (ack: boolean) => set({ warningAcknowledged: ack }),
  setShowExtensionModal: (show: boolean) => set({ showExtensionModal: show }),
  setShowExpiredModal: (show: boolean) => set({ showExpiredModal: show }),

  clearSession: () => {
    set({
      activeSession: null,
      elapsedTime: null,
      remainingSeconds: null,
      startError: null,
      stopError: null,
      extendError: null,
      startingLabId: null,
      stoppingLabId: null,
      extendingSessionId: null,
      showWarningModal: false,
      showExtensionModal: false,
      showExpiredModal: false,
      warningAcknowledged: false
    });
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
  },

  clearStartError: () => set({ startError: null }),

  markSessionEnded: (sessionId: string, status: LabStatus = 'stopped') => {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
    const current = get().activeSession;
    set({
      activeSession: current && current.sessionId === sessionId ? { ...current, status, remainingSeconds: 0 } : current,
      remainingSeconds: 0,
      elapsedTime: status === 'expired' ? 'Expired' : 'Ended',
      showWarningModal: false,
      showExtensionModal: false,
      showExpiredModal: false,
    });
    // The final token balance (billing has settled the session).
    try {
      useLabTokenStore.getState().fetchStudentLabTokens();
    } catch (_) {}
  },

  setActiveSession: (session: LabSession | null) => {
    set({ activeSession: session });
    if (session && ['running', 'starting', 'expiring_soon', 'RUNNING', 'STARTING', 'EXPIRING_SOON'].includes(session.status)) {
      startCountdownTimer(get, set);
    } else {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
    }
  }
}));

// Sign-out / account switch: the next student on this tab never inherits this lab session.
registerLogoutCleanup(() => useLabSessionStore.getState().clearSession());
