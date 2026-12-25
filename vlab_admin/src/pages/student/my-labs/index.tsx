import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Header } from '@/components/layout/header';
import { Main } from '@/components/layout/main';
import { useLabStore } from '@/stores/labStore';
import { MyLabsHeader } from './components/my-labs-header';
import { ActiveLabs } from './components/active-labs';
import { LabCard } from './components/lab-card';
import { LabCatalogFilters, applyCatalogFilters, EMPTY_CATALOG_FILTERS, type LabCatalogFilterState } from './components/lab-catalog-filters';
import { LabDetailsDialog } from './components/lab-details-dialog';
import { getSavedLabActivities } from '@/Utils/labActivityTracker';
import { AlertCircle, Loader2, BookOpen, FlaskConical } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useSearch, useNavigate } from '@tanstack/react-router';
import { useAuthStore } from '@/stores/auth-store';
import { useLabSessionStore } from '@/stores/labSessionStore';
import { useTransactionStore } from '@/stores/transactionStore';
import { SessionTimeoutModal } from './components/session-timeout-modal';
import { TenMinuteWarningModal } from './components/ten-minute-warning-modal';
import { ExtendSessionModal } from './components/extend-session-modal';
import { PaymentGateway } from './components/payment-gateway';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DotnetSelectionModal } from './components/dotnet-selection-modal';
import { PurchaseCreditModal } from './components/purchase-credit-modal';
import { TokenPackagesModal } from './components/token-packages-modal';
import { useLabTokenStore } from '@/stores/labTokenStore';
import { getSemesterCourseListByProgrammeId, getSemesterLabs, getStudentPurchasedProgrammes } from '@/Utils/lmsApi_paths';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { isDirectStudent } from '@/lib/student-kind';
import { getVirtualLabRoute } from '@/lib/virtual-labs';
import { fetchStudentLabAccess } from '@/Utils/GetApiHandler';

function matchLabForCourse<T extends { id?: any; labId?: any; title?: any; name?: any }>(
  labs: T[],
  courseName: string,
  courseCode = ''
): T | undefined {
  const cName = (courseName || '').toLowerCase();
  const cCode = (courseCode || '').toLowerCase();
  const byToken = (idNeedles: string[], titleNeedles: string[] = idNeedles) =>
    labs.find((l) => {
      const lTitle = String(l.title || l.name || '').toLowerCase();
      const lId = String(l.id || l.labId || '').toLowerCase();
      return idNeedles.some((k) => lId.includes(k)) || titleNeedles.some((k) => lTitle.includes(k));
    });

  if (cName.includes('postgres')) return byToken(['postgres']);
  if (cName.includes('oracle')) return byToken(['oracle']);
  if (cName.includes('mysql')) return byToken(['mysql', 'dbms']);
  if (cName.includes('database') || cName.includes('dbms') || cName.includes('sql') || cName.includes('rdbms')) {
    return byToken(['mysql', 'dbms'], ['dbms', 'sql', 'mysql']);
  }

  if (cName.includes('.net') || cName.includes('dotnet') || cCode.includes('4011')) {
    return byToken(['dotnet', 'dotnet-lab'], ['dotnet', '.net']);
  }
  if (cName.includes('c#') || cName.includes('csharp')) {
    return byToken(['csharp'], ['c#', 'csharp']) || byToken(['dotnet']);
  }
  if (cName.includes('c++') || cName.includes('cpp')) return byToken(['cpp'], ['c++', 'cpp']);
  if (cName.includes('data structure') || /\bdsa\b/.test(cName)) return byToken(['dsa'], ['dsa', 'data structure']);
  if (cName.includes('object oriented') || /\boop\b/.test(cName)) return byToken(['oop'], ['oop', 'object-oriented']);
  if (cName.includes('programming with c') || cName.includes('programming in c') || /\bc programming\b/.test(cName)) {
    return labs.find((l) => String(l.id || l.labId || '').toLowerCase() === 'c-lab') || byToken(['dotnet']);
  }

  if (cName.includes('deep learning')) return byToken(['deep-learning'], ['deep learning']);
  if (cName.includes('machine learning') || /\bml\b/.test(cName)) return byToken(['ml-lab'], ['machine learning']);
  if (cName.includes('artificial intelligence') || /\bai\b/.test(cName)) return byToken(['ai-lab'], ['artificial intelligence']);
  if (cName.includes('data visualization')) return byToken(['data-visualization'], ['data visualization']);
  if (cName.includes('data analytics')) return byToken(['data-analytics'], ['data analytics']);
  if (cName.includes('statistical computing')) return byToken(['statistical-computing'], ['statistical computing']);
  if (cName.includes('probability') || cName.includes('statistics')) return byToken(['probability-statistics'], ['probability', 'statistics']);
  if (cName.includes('matlab') || cName.includes('octave')) return byToken(['matlab']);
  if (cName.includes('r programming') || /\br\b/.test(cName)) return byToken(['r-programming'], ['r programming']);
  if (cName.includes('hadoop')) return byToken(['apache-hadoop', 'hadoop']);
  if (cName.includes('spark')) return byToken(['apache-spark', 'spark']);
  if (cName.includes('kafka')) return byToken(['apache-kafka', 'kafka']);
  if (cName.includes('big data')) return byToken(['big-data'], ['big data']);
  if (cName.includes('data science')) return byToken(['data-science'], ['data science']);

  if (cName.includes('kubernetes') || cName.includes('k8s')) return byToken(['kubernetes']);
  if (cName.includes('terraform')) return byToken(['terraform']);
  if (cName.includes('jenkins')) return byToken(['jenkins']);
  if (cName.includes('ansible')) return byToken(['ansible']);
  if (cName.includes('ci/cd') || cName.includes('cicd')) return byToken(['cicd'], ['ci/cd']);
  if (cName.includes('docker')) return byToken(['docker']);

  if (cName.includes('flutter') || cName.includes('dart')) return byToken(['flutter']);
  if (cName.includes('react')) return byToken(['react']);
  if (cName.includes('node.js') || cName.includes('nodejs')) return byToken(['nodejs'], ['node.js', 'nodejs']);
  if (cName.includes('php') || cName.includes('laravel')) return byToken(['php-laravel'], ['php', 'laravel']);

  if (cName.includes('shell script') || cName.includes('bash')) return byToken(['shell-scripting'], ['shell scripting']);
  if (cName.includes('redhat') || cName.includes('rhel')) return byToken(['redhat']);
  if (cName.includes('kali')) return byToken(['kali']);
  if (cName.includes('linux')) return byToken(['linux']);

  if (cName.includes('android emulator')) return byToken(['android-emulator', 'mobile-app']);
  if (cName.includes('android') || cName.includes('mobile')) return byToken(['mobile-app', 'android']);
  if (cName.includes('agile')) return byToken(['agile']);
  if (cName.includes('software eng')) return byToken(['software-eng'], ['software eng']);
  if (cName.includes('testing') || cName.includes('selenium')) return byToken(['testing'], ['testing', 'selenium']);
  if (cName.includes('python')) return byToken(['python']);
  if (cName.includes('java') && !cName.includes('javascript')) return byToken(['java']);
  return undefined;
}

/** Canonical lab key, same rule as the backend (LabCode without "lab-" / "-lab"). */
const labKey = (value: unknown) => String(value ?? '').toLowerCase().trim().replace(/^lab-/, '').replace(/-lab$/, '');

/** One entry of GET /student/labs/access. */
interface LabAccessEntry {
  id?: string;
  labCode: string;
  dbId?: number | string;
  status?: string;
  /** FREE: the Owner made this lab free, no tokens needed (decided by the backend). */
  labAccessType?: 'FREE' | 'PAID';
  isFree?: boolean;
  access?: {
    accessSource?: string;
    viaUniversity?: boolean;
    viaPurchase?: boolean;
    isFree?: boolean;
    practicalCredit?: number | null;
    remainingTokens?: number;
    hasTokens?: boolean;
    canLaunch?: boolean;
    needsTokens?: boolean;
    courses?: string[];
  };
  [key: string]: unknown;
}

const ACCESS_LABELS: Record<string, string> = {
  university: 'University',
  purchased: 'Purchased',
  both: 'University + Purchased',
  granted: 'Granted',
  // Free-only labs carry the FREE badge instead of a University/Personal label.
  free: '',
};

/** Same lab identity the server uses, so a .NET purchase lands on the Programming with C card. */
function labFamily(...parts: Array<string | number | null | undefined>) {
  const blob = parts.filter((part) => part != null && String(part).trim() !== '').join(' ').toLowerCase();
  if (
    blob.includes('4011') ||
    blob.includes('dotnet') ||
    blob.includes('.net') ||
    blob.includes('c#') ||
    blob.includes('programming with c') ||
    blob.includes('web technology')
  ) return 'dotnet';
  if (
    blob.includes('4031') ||
    blob.includes('dbms') ||
    blob.includes('sql') ||
    blob.includes('relational database') ||
    blob.includes('database management')
  ) return 'dbms';
  if (blob.includes('python')) return 'python';
  if (blob.includes('java') && !blob.includes('javascript')) return 'java';
  if (blob.includes('linux')) return 'linux';
  if (blob.includes('android') || blob.includes('mobile')) return 'android';
  if (blob.includes('data science') || blob.includes('data-science')) return 'data-science';
  if (blob.includes('big data') || blob.includes('big-data')) return 'big-data';
  const id = String(parts[0] || '').toLowerCase().trim().replace(/^lab-/, '').replace(/-lab$/, '');
  return id;
}

export default function MyLabs() {
  const { labs, categories, levels, isLoading, error, loadLabs, loadCategories } = useLabStore();
  const [catalogFilters, setCatalogFilters] = useState<LabCatalogFilterState>(EMPTY_CATALOG_FILTERS);
  const [detailsLabId, setDetailsLabId] = useState<string | null>(null);
  const { auth } = useAuthStore();
  const { user, updateUser } = auth;
  const { transactions, fetchTransactions, addTransaction } = useTransactionStore();
  const navigate = useNavigate();

  const searchParams = useSearch({ strict: false }) as { semester?: string; programId?: string };
  const hasCourseFilter = Boolean(searchParams.semester || searchParams.programId);
  const semesterFilterQuery = searchParams.semester || '';
  const programIdQuery = searchParams.programId || (hasCourseFilter ? '1' : '');

  const { activeSession, startingLabId, stoppingLabId, elapsedTime, startError, loadActiveSession, startLab, stopLab, clearStartError } = useLabSessionStore();

  const [pendingStop, setPendingStop] = useState<{ sessionId: string, labId: string } | null>(null);
  const [showStopModal, setShowStopModal] = useState(false);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [showCreditModal, setShowCreditModal] = useState<any>(null);
  const [showDirectPurchaseModal, setShowDirectPurchaseModal] = useState<any>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [showDotnetModal, setShowDotnetModal] = useState(false);
  const [selectedDotnetLabId, setSelectedDotnetLabId] = useState<string | null>(null);
  const { labWallets, fetchStudentLabTokens } = useLabTokenStore();
  const [tokenPackagesModalOpen, setTokenPackagesModalOpen] = useState(false);
  const [selectedTokenLabId, setSelectedTokenLabId] = useState<string | undefined>(undefined);
  const [selectedTokenLabTitle, setSelectedTokenLabTitle] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchStudentLabTokens();
    fetchTransactions();
  }, [fetchStudentLabTokens, fetchTransactions]);

  const isDirectUser = useMemo(() => isDirectStudent(user), [user]);

  // Backend source of truth for which labs this student may use (university ∪ purchased) and
  // the lab-specific token balance. Reloaded whenever wallets change (e.g. after a purchase).
  const [accessLabs, setAccessLabs] = useState<LabAccessEntry[] | null>(null);
  useEffect(() => {
    if (!user?.userId && !user?.email) return;
    let cancelled = false;
    fetchStudentLabAccess()
      .then((res: { labs?: LabAccessEntry[] }) => {
        if (!cancelled && Array.isArray(res?.labs)) setAccessLabs(res.labs);
      })
      .catch(() => {
        // Keep the previous list; the page falls back to its own calculation when this is null.
      });
    return () => {
      cancelled = true;
    };
  }, [user?.userId, user?.email, labWallets]);

  const accessByKey = useMemo(() => {
    const map = new Map<string, LabAccessEntry>();
    (accessLabs || []).forEach((entry) => {
      [entry.labCode, entry.id, entry.dbId].forEach((k) => {
        if (k !== undefined && k !== null && k !== '') {
          map.set(String(k).toLowerCase(), entry);
          map.set(labKey(k), entry);
        }
      });
    });
    return map;
  }, [accessLabs]);

  // Dynamic Semester Courses & Mapped Labs State
  const [semesterCourses, setSemesterCourses] = useState<any[]>([]);
  const [semesterNotice, setSemesterNotice] = useState('');
  const [isCoursesLoading, setIsCoursesLoading] = useState(false);

  // Total Assigned Labs across all enrolled student programs
  const [allEnrolledMappedLabs, setAllEnrolledMappedLabs] = useState<any[]>([]);
  const [isEnrolledLabsLoading, setIsEnrolledLabsLoading] = useState(false);

  useEffect(() => {
    loadLabs();
    loadCategories();
  }, [loadLabs, loadCategories]);

  useEffect(() => {
    if (!user?.userId && !user?.email) return;
    const userId = String(user.userId ?? user.email);
    loadActiveSession(userId);
  }, [user, loadActiveSession]);

  // Semester labs come from the backend, which checks programme and semester ownership.
  useEffect(() => {
    if (!programIdQuery || !semesterFilterQuery || isDirectUser) {
      setSemesterCourses([]);
      setSemesterNotice('');
      return;
    }

    setIsCoursesLoading(true);
    getSemesterLabs(programIdQuery, semesterFilterQuery)
      .then((res: any) => {
        if (!res?.authorized) {
          setSemesterCourses([]);
          setSemesterNotice('This programme or semester is not part of your LMS enrolment.');
          return;
        }
        let courses = res?.courses || res?.courseList || [];
        if (Array.isArray(courses) && Array.isArray(res?.labs) && res.labs.length > 0) {
          courses = courses.map((c: any) => {
            if (c.mappedLab && (c.mappedLab.labId || c.mappedLab.LabId)) return c;
            const matchedInLabs = res.labs.find((l: any) =>
              (l.courseCode && l.courseCode === (c.courseCode || c.code)) ||
              (l.courseName && l.courseName === (c.courseName || c.name))
            );
            if (matchedInLabs?.mappedLab) {
              return { ...c, mappedLab: matchedInLabs.mappedLab };
            }
            if (matchedInLabs?.lab) {
              return { ...c, mappedLab: { labId: matchedInLabs.lab.id || matchedInLabs.lab.labId, title: matchedInLabs.lab.title } };
            }
            return c;
          });
        }
        setSemesterCourses(Array.isArray(courses) ? courses : []);
        setSemesterNotice('');
      })
      .catch(() => {
        setSemesterCourses([]);
        setSemesterNotice('LMS course data is temporarily unavailable. Your session is still active.');
      })
      .finally(() => {
        setIsCoursesLoading(false);
      });
  }, [programIdQuery, semesterFilterQuery, isDirectUser]);

  // Fetch all assigned labs across all enrolled programs for general "My Labs" view (LMS Students only)
  useEffect(() => {
    if (!user) return;
    if (isDirectUser) {
      setAllEnrolledMappedLabs([]);
      setIsEnrolledLabsLoading(false);
      return;
    }

    const studentId = user.studentId || (user as any).StudentDegreeAdmissionId || (user as any).externalStudentId || user.userId;

    setIsEnrolledLabsLoading(true);

    const loadEnrolledLabs = async () => {
      let programIds: string[] = [];

      if (user.programmesList && Array.isArray(user.programmesList) && user.programmesList.length > 0) {
        programIds = user.programmesList
          .map((p: any) => String(p.programmeId || p.programId || ''))
          .filter(Boolean);
      }

      if (programIds.length === 0 && studentId) {
        try {
          const res: any = await getStudentPurchasedProgrammes(studentId);
          const rawProgs = res?.programmeList || res?.rawData?.programmeList || [];
          programIds = rawProgs
            .map((p: any) => String(p.programmeId || p.programId || ''))
            .filter(Boolean);
        } catch (e) {
          console.warn("Failed to fetch purchased programmes:", e);
        }
      }

      programIds = Array.from(new Set(programIds));

      const allMapped: any[] = [];
      const seenLabKeys = new Set<string>();

      await Promise.all(
        programIds.map(async (pid) => {
          try {
            const res: any = await getSemesterCourseListByProgrammeId(pid);
            const allCourses = res?.courseList || res?.courses || res?.rawData?.courseList || res?.rawData?.courselist || [];
            const semList = res?.semesterList || res?.rawData?.semesterList || [];

            let coursesToProcess: any[] = [...allCourses];
            if (semList && Array.isArray(semList)) {
              semList.forEach((s: any) => {
                const sCourses = s?.courseList || s?.courselist || [];
                coursesToProcess.push(...sCourses);
              });
            }

            coursesToProcess.forEach((c: any, idx: number) => {
              const cCode = String(c.courseCode || c.code || c.subjectCode || `CRS-${idx + 1}`);
              const cName = c.courseName || c.name || c.subjectName || `Course ${cCode}`;
              const mappedLabObj = c.mappedLab || (c.labId ? { labId: c.labId, title: c.labTitle } : null);

              if (mappedLabObj && (mappedLabObj.labId || mappedLabObj.LabId)) {
                const mId = String(mappedLabObj.labId || mappedLabObj.LabId);
                const uniqueKey = `${mId}-${cCode}`;

                if (!seenLabKeys.has(uniqueKey)) {
                  seenLabKeys.add(uniqueKey);

                  const labMatch = labs.find((l) => {
                    const lId = String(l.id || l.labId || l.LabId || '');
                    return (
                      lId === mId ||
                      lId.replace('lab-', '') === mId.replace('lab-', '')
                    );
                  });

                  const defaultCred = cCode.includes('4031') ? 90 : (cCode.includes('4011') ? 80 : 60);
                  const practicalCredit = Number(
                    c.practicalCredit ||
                    mappedLabObj.practicalCredit ||
                    mappedLabObj.tokens ||
                    mappedLabObj.credits ||
                    c.credits ||
                    defaultCred
                  );
                  const cleanMId = mId.toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
                  const matchedW = (labWallets || []).find((w) => {
                    const wId = String(w.labId || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
                    return wId === cleanMId || wId === mId.toLowerCase();
                  });
                  const finalTokens = matchedW ? Math.max(0, Number(matchedW.remainingTokens || 0)) : practicalCredit;

                  if (labMatch) {
                    allMapped.push({
                      ...labMatch,
                      title: cName,
                      mappedLabTitle: mappedLabObj.title || labMatch.title,
                      courseCode: cCode,
                      courseName: cName,
                      practicalCredit,
                      remainingTokens: finalTokens,
                      tokens: finalTokens,
                      availableTokens: finalTokens,
                      credits: practicalCredit,
                      image: labMatch.image || labMatch.logo || null,
                      logo: labMatch.logo || labMatch.image || null,
                      durationMinutes: practicalCredit,
                      semesterId: c.semesterId,
                      courseDetailsId: c.courseDetailsId,
                    });
                  } else {
                    allMapped.push({
                      id: mId,
                      title: cName,
                      subtitle: mappedLabObj.title || 'Course Assigned Lab',
                      category: 'Course Lab',
                      durationMinutes: practicalCredit,
                      credits: practicalCredit,
                      practicalCredit,
                      remainingTokens: finalTokens,
                      tokens: finalTokens,
                      availableTokens: finalTokens,
                      status: 'active',
                      courseCode: cCode,
                      courseName: cName,
                      mappedLabTitle: mappedLabObj.title,
                      image: mappedLabObj?.image || mappedLabObj?.logo || null,
                      logo: mappedLabObj?.logo || mappedLabObj?.image || null,
                      semesterId: c.semesterId,
                      courseDetailsId: c.courseDetailsId,
                    });
                  }
                }
              } else {
                  const autoMatch = matchLabForCourse(labs, cName, cCode);
                  if (autoMatch) {
                    const uniqueKey = `${autoMatch.id}-${cCode}`;
                    if (!seenLabKeys.has(uniqueKey)) {
                      seenLabKeys.add(uniqueKey);
                      const defaultCred = cCode.includes('4031') ? 90 : (cCode.includes('4011') ? 80 : 60);
                      const practicalCredit = Number(c.practicalCredit || c.credits || defaultCred);
                      const cleanAId = String(autoMatch.id || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
                      const matchedW = (labWallets || []).find((w) => {
                        const wId = String(w.labId || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
                        return wId === cleanAId;
                      });
                      const finalTokens = matchedW ? Math.max(0, Number(matchedW.remainingTokens || 0)) : practicalCredit;
                      allMapped.push({
                        ...autoMatch,
                        title: cName,
                        mappedLabTitle: autoMatch.title,
                        courseCode: cCode,
                        courseName: cName,
                        practicalCredit,
                        remainingTokens: finalTokens,
                        tokens: finalTokens,
                        availableTokens: finalTokens,
                        credits: practicalCredit,
                        image: autoMatch.image || autoMatch.logo || null,
                        logo: autoMatch.logo || autoMatch.image || null,
                        durationMinutes: practicalCredit,
                        semesterId: c.semesterId,
                        courseDetailsId: c.courseDetailsId,
                      });
                    }
                  }
                }
              });
          } catch (e) {
            console.warn(`Failed to load courses for program ${pid}:`, e);
          }
        })
      );

      setAllEnrolledMappedLabs(allMapped);
      setIsEnrolledLabsLoading(false);
    };

    loadEnrolledLabs();
  }, [user?.userId, labs.length, isDirectUser]);

  // Live Token Wallet & Session Dynamic Sync (1 token per 1 minute runtime)
  useEffect(() => {
    if (!user) return;
    const activeStatus = String(activeSession?.status || (activeSession as any)?.Status || '').toLowerCase();
    if (!activeSession || !['running', 'expiring_soon'].includes(activeStatus) || !activeSession.startedAt) return;

    const deductionInterval = setInterval(() => {
      fetchStudentLabTokens();
      fetchTransactions();
    }, 30000);
    return () => clearInterval(deductionInterval);
  }, [user, activeSession, fetchStudentLabTokens, fetchTransactions]);

  const isLabActive = (lab: any) => {
    if (!activeSession?.labId) return false;
    const sessionStatus = String(activeSession.status || (activeSession as any)?.Status || '').toLowerCase();
    if (!['running', 'starting', 'expiring_soon'].includes(sessionStatus)) return false;
    const norm = (v: any) => String(v || '').toLowerCase().trim().replace(/^lab-/, '').replace(/-lab$/, '');
    const sLabId = norm(activeSession.labId);
    const lId = norm(lab.id || lab.labId || lab.LabId || lab.labCode);
    const lTitle = String(lab.title || lab.name || '').toLowerCase().trim();
    return Boolean(sLabId && (sLabId === lId || sLabId === lTitle)) || activeSession.labId === lab.id;
  };

  // Derived state for active labs
  const activeLabs = useMemo(() => {
    if (!activeSession) return [];
    const sessionStatus = String(activeSession.status || (activeSession as any)?.Status || '').toLowerCase();
    if (!['running', 'starting', 'expiring_soon'].includes(sessionStatus)) return [];
    return labs.filter(isLabActive);
  }, [labs, activeSession]);

  // Extract any additional labs the student explicitly purchased credits/tokens for
  const purchasedLabsList = useMemo(() => {
    const seenKeys = new Set<string>();
    const result: any[] = [];

    // For LMS / University students, ONLY include labs that have an actual completed purchase transaction!
    // Never auto-include unassigned lab wallets from initial seeds.
    if (!isDirectUser) {
      (transactions || []).forEach((tx) => {
        const isCompleted = tx.status === 'Completed' || (!tx.status && tx.status !== 'Failed');
        if (isCompleted && tx.type === 'Credit') {
          const tLabId = tx.labId ? String(tx.labId).toLowerCase().trim() : '';
          const cleanTLabId = tLabId.replace(/^lab-/, '').replace(/-lab$/, '');
          const tLabName = tx.labName ? String(tx.labName).toLowerCase().trim() : '';

          if (cleanTLabId || tLabName) {
            const match = labs.find((l) => {
              const lId = String(l.id || l.labId || l.LabId || '').toLowerCase().trim();
              const cleanLId = lId.replace(/^lab-/, '').replace(/-lab$/, '');
              const lTitle = String(l.title || l.name || '').toLowerCase().trim();
              return (
                cleanLId === cleanTLabId ||
                lId === tLabId ||
                (tLabName && (lTitle.includes(tLabName) || tLabName.includes(lTitle)))
              );
            });

            if (match) {
              const key = String(match.id || match.labId || match.title).toLowerCase();
              if (!seenKeys.has(key)) {
                const w = (labWallets || []).find((wallet) => {
                  const wId = String(wallet.labId || '').toLowerCase().trim().replace(/^lab-/, '').replace(/-lab$/, '');
                  return wId === cleanTLabId;
                });
                const walletTokens = w ? Number(w.remainingTokens ?? (Number(w.purchasedTokens || 0) - Number(w.usedTokens || 0))) : Number(tx.amount || 0);
                const rem = walletTokens;
                if (rem > 0) {
                  seenKeys.add(key);
                  result.push({
                    ...match,
                    remainingTokens: rem,
                    availableTokens: rem,
                    tokens: rem,
                    subtitle: 'Purchased Lab Access',
                    category: match.category || 'Purchased Lab',
                  });
                }
              }
            } else if (tx.labName) {
              const key = cleanTLabId || String(tx.labName).toLowerCase();
              if (!seenKeys.has(key)) {
                seenKeys.add(key);
                result.push({
                  id: cleanTLabId ? `purchased-${cleanTLabId}` : `purchased-${Date.now()}`,
                  title: tx.labName,
                  subtitle: 'Purchased Lab Access',
                  category: 'Purchased Lab',
                  durationMinutes: Number(tx.amount || 60),
                  credits: Number(tx.amount || 60),
                  remainingTokens: Number(tx.amount || 60),
                  availableTokens: Number(tx.amount || 60),
                  tokens: Number(tx.amount || 60),
                  status: 'active',
                });
              }
            }
          }
        }
      });

      // Also include any personal labs in labWallets where student has remaining tokens > 0
      (labWallets || []).forEach((w) => {
        const remaining = Number(w.remainingTokens ?? (Number(w.purchasedTokens || 0) - Number(w.usedTokens || 0)));
        if (remaining > 0) {
          const rawWId = String(w.labId || '').toLowerCase().trim();
          const cleanWId = rawWId.replace(/^lab-/, '').replace(/-lab$/, '');

          const match = labs.find((l) => {
            const lId = String(l.id || l.labId || l.LabId || '').toLowerCase().trim();
            const cleanLId = lId.replace(/^lab-/, '').replace(/-lab$/, '');
            const lTitle = String(l.title || l.name || '').toLowerCase();
            return (
              lId === rawWId ||
              cleanLId === cleanWId ||
              lTitle.includes(cleanWId) ||
              cleanWId.includes(lTitle)
            );
          });

          if (match) {
            const key = String(match.id || match.labId || match.title).toLowerCase();
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              result.push({
                ...match,
                remainingTokens: remaining,
                availableTokens: remaining,
                tokens: remaining,
                subtitle: 'Purchased Lab Access',
                category: match.categoryName || match.category || 'Purchased Lab',
                categoryId: match.categoryId ?? null,
                categoryName: match.categoryName ?? null,
              });
            }
          }
        }
      });

      return result;
    }

    // Direct student logic: include labs with tokens in student labWallets
    (labWallets || []).forEach((w) => {
      const remaining = Number(w.remainingTokens ?? (Number(w.purchasedTokens || 0) - Number(w.usedTokens || 0)));
      if (remaining > 0) {
        const rawWId = String(w.labId || '').toLowerCase().trim();
        const cleanWId = rawWId.replace(/^lab-/, '').replace(/-lab$/, '');

        const match = labs.find((l) => {
          const lId = String(l.id || l.labId || l.LabId || '').toLowerCase().trim();
          const cleanLId = lId.replace(/^lab-/, '').replace(/-lab$/, '');
          const lTitle = String(l.title || l.name || '').toLowerCase();
          return (
            lId === rawWId ||
            cleanLId === cleanWId ||
            lTitle.includes(cleanWId) ||
            cleanWId.includes(lTitle)
          );
        });

        if (match) {
          const key = String(match.id || match.labId || match.title).toLowerCase();
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            result.push({
              ...match,
              remainingTokens: remaining,
              availableTokens: remaining,
              tokens: remaining,
              subtitle: 'Purchased Lab Access',
              category: match.category || 'Purchased Lab',
            });
          }
        } else {
          const key = cleanWId || rawWId;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            const title = cleanWId.charAt(0).toUpperCase() + cleanWId.slice(1);
            result.push({
              id: rawWId || `purchased-${Date.now()}`,
              title: title.includes('Lab') ? title : `${title} Lab`,
              subtitle: 'Purchased Lab Access',
              category: 'Purchased Lab',
              durationMinutes: 90,
              credits: remaining,
              remainingTokens: remaining,
              availableTokens: remaining,
              tokens: remaining,
              status: 'active',
            });
          }
        }
      }
    });

    // Also include labs from transactions
    (transactions || []).forEach((tx) => {
      const isCompleted = tx.status === 'Completed' || (!tx.status && tx.status !== 'Failed');
      if (isCompleted && tx.type === 'Credit') {
        const tLabId = tx.labId ? String(tx.labId).toLowerCase() : '';
        const tLabName = tx.labName ? String(tx.labName).toLowerCase() : '';

        if (tLabId || tLabName) {
          const match = labs.find((l) => {
            const lId = String(l.id || l.labId || l.LabId || '').toLowerCase();
            const lTitle = String(l.title || l.name || '').toLowerCase();
            return (
              (tLabId && (lId === tLabId || lId.replace(/^lab-/, '').replace(/-lab$/, '') === tLabId.replace(/^lab-/, '').replace(/-lab$/, ''))) ||
              (tLabName && lTitle.includes(tLabName))
            );
          });

          if (match) {
            const key = String(match.id || match.labId || match.title).toLowerCase();
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              result.push({
                ...match,
                subtitle: 'Purchased Lab Access',
                category: match.categoryName || match.category || 'Purchased Lab',
                categoryId: match.categoryId ?? null,
                categoryName: match.categoryName ?? null,
              });
            }
          } else if (tx.labName) {
            const key = String(tx.labId || tx.labName).toLowerCase();
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              result.push({
                id: tx.labId || `purchased-${Date.now()}`,
                title: tx.labName,
                subtitle: 'Purchased Lab Access',
                category: 'Purchased Lab',
                durationMinutes: 90,
                credits: tx.amount || 50,
                status: 'active',
              });
            }
          }
        }
      }
    });

    return result;
  }, [transactions, labs, labWallets, isDirectUser]);

  const displayLabs = useMemo(() => {
    const currentStudentEmail = user?.email?.toLowerCase();

    // Map of lab IDs specifically purchased by the student
    const purchasedLabNames = new Set<string>();
    const purchasedLabIds = new Set<string>();

    // 1. Add all lab IDs from active student labWallets
    (labWallets || []).forEach(w => {
      const remaining = Number(w.remainingTokens ?? (Number(w.purchasedTokens || 0) - Number(w.usedTokens || 0)));
      if (remaining > 0) {
        const rawWId = String(w.labId || '').toLowerCase().trim();
        const cleanWId = rawWId.replace(/^lab-/, '').replace(/-lab$/, '');
        purchasedLabIds.add(rawWId);
        purchasedLabIds.add(cleanWId);
        purchasedLabIds.add(`lab-${cleanWId}`);
        purchasedLabIds.add(`${cleanWId}-lab`);
        purchasedLabNames.add(cleanWId);
      }
    });

    // 2. Add labs from transactions
    (transactions || []).forEach(tx => {
      const isSuccess = tx.status === 'Completed' || (!tx.status && tx.status !== 'Failed');
      if (isSuccess && tx.type === 'Credit') {
        const isOwner = !currentStudentEmail || !tx.studentEmail || tx.studentEmail.toLowerCase() === currentStudentEmail || !tx.studentEmail;
        if (isOwner) {
          if (tx.labId) {
            String(tx.labId).toLowerCase().split(',').forEach(id => {
              const cleanId = id.trim();
              if (cleanId) {
                purchasedLabIds.add(cleanId);
                purchasedLabIds.add(cleanId.replace(/^lab-/, '').replace(/-lab$/, ''));
              }
            });
          }
          if (tx.labName) purchasedLabNames.add(String(tx.labName).toLowerCase());
          if (tx.description) purchasedLabNames.add(String(tx.description).toLowerCase());
        }
      }
    });

    const enrolledUniversityLabIds = new Set(
      allEnrolledMappedLabs.map(l => String(l.id || l.labId || l.LabId || l.title || '').toLowerCase())
    );

    const tagLabWithAccess = (labItem: any) => {
      // Backend access wins whenever it has loaded.
      if (accessLabs) {
        const ref = labItem.mappedLab?.labId || labItem.id || labItem.labId || labItem.LabId || labItem.labCode;
        const entry = accessByKey.get(String(ref ?? '').toLowerCase()) || accessByKey.get(labKey(ref));
        if (!entry) {
          return { ...labItem, accessType: 'catalogue', accessLabel: '', isPurchased: false, isUniversity: false, remainingTokens: 0, availableTokens: 0, tokens: 0 };
        }
        const a = entry.access || {};
        const isFree = Boolean(entry.isFree || a.isFree);
        // University lab with no wallet yet: its course credit is added on first start.
        // FREE labs show no token figures at all (nothing is ever deducted for them).
        const shownTokens = isFree ? 0 : (a.hasTokens ? Number(a.remainingTokens || 0) : (a.canLaunch ? Number(a.practicalCredit || 0) : 0));
        return {
          ...labItem,
          isFree,
          labAccessType: isFree ? 'FREE' : 'PAID',
          accessSource: a.accessSource,
          // A lab that is only free (not assigned or purchased) gets no University/Personal label.
          accessType: a.viaUniversity ? 'university' : (a.accessSource === 'free' ? 'free' : 'personal'),
          accessLabel: ACCESS_LABELS[a.accessSource ?? ''] || '',
          isUniversity: Boolean(a.viaUniversity),
          isPurchased: Boolean(a.viaPurchase) || a.accessSource === 'granted',
          practicalCredit: a.practicalCredit ?? labItem.practicalCredit,
          canLaunch: Boolean(a.canLaunch),
          needsTokens: Boolean(a.needsTokens),
          inactive: entry.status !== 'active',
          remainingTokens: shownTokens,
          availableTokens: shownTokens,
          tokens: shownTokens,
        };
      }
      const lId = String(labItem.id || labItem.labId || labItem.LabId || '').toLowerCase().trim();
      const cleanLId = lId.replace(/^lab-/, '').replace(/-lab$/, '');
      const lTitle = String(labItem.title || labItem.name || '').toLowerCase().trim();
      const cCode = String(labItem.courseCode || '').toUpperCase();

      const family = labFamily(lId, lTitle, labItem.courseName, labItem.mappedLabTitle, cCode);
      const walletMatch = (labWallets || []).find((w) => labFamily(w.labId, w.labTitle) === family);

      const fallbackCred = (cleanLId.includes('dbms') || cCode.includes('4031')) ? 90 : ((cleanLId.includes('dotnet') || cCode.includes('4011')) ? 80 : 60);

      const isUniversity = !isDirectUser && (
        hasCourseFilter ||
        Boolean(labItem.courseCode) ||
        Boolean(labItem.courseName) ||
        enrolledUniversityLabIds.has(lId) ||
        enrolledUniversityLabIds.has(cleanLId) ||
        enrolledUniversityLabIds.has(lTitle)
      );

      const coursePracticalTokens = Number(
        labItem.practicalCredit ||
        labItem.credits ||
        (isUniversity ? fallbackCred : 0)
      );

      const walletRemainingTokens = walletMatch
        ? Number(
            walletMatch.remainingTokens ??
            (
              Number(walletMatch.purchasedTokens || 0) -
              Number(walletMatch.usedTokens || 0)
            )
          )
        : 0;

      // Completed Razorpay purchases for this lab. University allocations are not purchases.
      const txCredits = (transactions || []).reduce((sum, tx) => {
        const isSuccess = tx.status === 'Completed' || (!tx.status && tx.status !== 'Failed');
        if (!isSuccess || tx.type !== 'Credit') return sum;
        const method = String(tx.paymentMethod || '').toLowerCase();
        const description = String(tx.description || '').toLowerCase();
        if (method === 'university allocation' || description.includes('university course allocation')) return sum;
        const isOwner = !currentStudentEmail || !tx.studentEmail || tx.studentEmail.toLowerCase() === currentStudentEmail;
        if (!isOwner) return sum;

        const txFamily = labFamily(tx.labId, tx.labName, tx.description);
        return txFamily === family ? sum + (Number(tx.tokens ?? tx.amount) || 0) : sum;
      }, 0);

      const assignedUniTokens = coursePracticalTokens || (isUniversity ? fallbackCred : 0);
      const usedTokens = Number(walletMatch?.usedTokens || 0);
      const walletPurchased = Number(walletMatch?.purchasedTokens || 0);

      let effectiveRemainingTokens = 0;
      if (isUniversity) {
        const allocationLeft = walletMatch ? Math.max(0, walletRemainingTokens) : assignedUniTokens;
        const purchaseAlreadyInWallet = Number(walletMatch?.extraPurchasedTokens || 0) > 0;
        // A completed purchase must show on this lab even when the university minutes are already used.
        effectiveRemainingTokens = (!purchaseAlreadyInWallet && txCredits > 0)
          ? allocationLeft + txCredits
          : allocationLeft;
      } else if (walletMatch) {
        effectiveRemainingTokens = Number(walletMatch.remainingTokens ?? Math.max(0, walletPurchased - usedTokens));
      } else if (txCredits > 0) {
        effectiveRemainingTokens = Math.max(0, txCredits - usedTokens);
      } else {
        const itemTokens = Number(labItem.remainingTokens ?? labItem.availableTokens ?? labItem.tokens ?? 0);
        effectiveRemainingTokens = Math.max(0, itemTokens - usedTokens);
      }

      // Only count as purchased if the student actually has remaining tokens > 0
      const hasPurchasedTokens = effectiveRemainingTokens > 0 && Boolean(
        (walletMatch && walletRemainingTokens > 0) ||
        txCredits > 0 ||
        purchasedLabIds.has(lId) ||
        purchasedLabIds.has(cleanLId) ||
        Array.from(purchasedLabNames).some(name => (lTitle && name && (lTitle.includes(name) || name.includes(lTitle))))
      );

      const isPurchased = hasPurchasedTokens;

      let accessType: 'personal' | 'university' | 'catalogue' = 'catalogue';
      let accessLabel = '';

      if (isUniversity) {
        accessType = 'university';
        accessLabel = 'University';
      } else if (isPurchased) {
        accessType = 'personal';
        accessLabel = 'Personal';
      }

      return {
        ...labItem,
        accessType,
        accessLabel,
        isPurchased: !isUniversity && isPurchased,
        isUniversity,
        practicalCredit: coursePracticalTokens,
        remainingTokens: effectiveRemainingTokens,
        availableTokens: effectiveRemainingTokens,
        tokens: effectiveRemainingTokens,
      };
};

    if (hasCourseFilter) {
      const mappedResults: any[] = [];

      (semesterCourses || []).forEach((c: any, idx: number) => {
        const cCode = String(c.courseCode || c.code || c.subjectCode || `CRS-${idx + 1}`);
        const cName = c.courseName || c.name || c.subjectName || `Course ${cCode}`;
        const defaultCred = cCode.includes('4031') ? 90 : (cCode.includes('4011') ? 80 : 60);
        const practicalCredit = Number(
          c.practicalCredit ||
          c.mappedLab?.practicalCredit ||
          c.mappedLab?.tokens ||
          c.mappedLab?.credits ||
          c.credits ||
          defaultCred
        );
        const mappedLabObj = c.mappedLab || (c.labId ? { labId: c.labId, title: c.labTitle } : null);

        if (mappedLabObj && (mappedLabObj.labId || mappedLabObj.LabId)) {
          const mId = String(mappedLabObj.labId || mappedLabObj.LabId);
          const labMatch = labs.find((l) => {
            const lId = String(l.id || l.labId || l.LabId || '');
            return lId === mId || lId.replace('lab-', '') === mId.replace('lab-', '');
          });

          const labTitle = mappedLabObj.title || labMatch?.title || labMatch?.name || 'Virtual Lab';
          if (labMatch) {
            mappedResults.push({
              ...labMatch,
              title: labTitle,
              subtitle: cName,
              mappedLabTitle: labTitle,
              courseCode: cCode,
              courseName: cName,
              practicalCredit,
              remainingTokens: practicalCredit,
              tokens: practicalCredit,
              availableTokens: practicalCredit,
              credits: practicalCredit,
              durationMinutes: practicalCredit,
              image: labMatch.image || labMatch.logo || null,
              logo: labMatch.logo || labMatch.image || null,
            });
          } else {
            mappedResults.push({
              id: mId,
              title: labTitle,
              subtitle: cName,
              category: 'Course Lab',
              durationMinutes: practicalCredit,
              credits: practicalCredit,
              practicalCredit,
              remainingTokens: practicalCredit,
              tokens: practicalCredit,
              availableTokens: practicalCredit,
              status: 'active',
              courseCode: cCode,
              courseName: cName,
              mappedLabTitle: labTitle,
              image: mappedLabObj?.image || mappedLabObj?.logo || null,
              logo: mappedLabObj?.logo || mappedLabObj?.image || null,
            });
          }
        } else {
          // If no explicit mappedLab is found, resolve matching lab from system catalog by keywords
          const autoMatch = matchLabForCourse(labs, cName, cCode) || (labs.length > 0 ? labs[idx % labs.length] : null);

          if (autoMatch) {
            mappedResults.push({
              ...autoMatch,
              title: autoMatch.title || cName,
              subtitle: cName,
              mappedLabTitle: autoMatch.title,
              courseCode: cCode,
              courseName: cName,
              practicalCredit,
              remainingTokens: practicalCredit,
              tokens: practicalCredit,
              availableTokens: practicalCredit,
              credits: practicalCredit,
              durationMinutes: practicalCredit,
              image: autoMatch.image || autoMatch.logo || null,
              logo: autoMatch.logo || autoMatch.image || null,
            });
          } else {
            mappedResults.push({
              id: `course-lab-${cCode.toLowerCase()}`,
              title: cName,
              subtitle: 'Course Assigned Lab',
              category: 'Course Lab',
              durationMinutes: practicalCredit,
              credits: practicalCredit,
              practicalCredit,
              remainingTokens: practicalCredit,
              tokens: practicalCredit,
              availableTokens: practicalCredit,
              status: 'active',
              courseCode: cCode,
              courseName: cName,
              mappedLabTitle: cName,
              image: null,
              logo: null,
            });
          }
        }
      });

      return mappedResults.map(tagLabWithAccess);
    }

    // Use backend access list (university ∪ purchased) for both LMS and direct students so
    // unpurchased catalogue labs never appear inside My Labs.
    if (accessLabs) {
      return accessLabs.map((entry) => {
        const catalogLab = (labs as Array<Record<string, unknown>>).find(
          (l) => labKey(l.id || l.labCode || l.labId) === labKey(entry.labCode)
        ) || {};
        return tagLabWithAccess({ ...entry, ...catalogLab, id: (catalogLab.id as string | undefined) || entry.labCode });
      });
    }

    // Fallback before /api/student/lab-access loads: direct students see only their purchased labs.
    if (isDirectUser) {
      return purchasedLabsList.map(tagLabWithAccess);
    }

    // Fallback (access lookup unavailable): previous client-side combination.
    const combined: any[] = [...allEnrolledMappedLabs];
    const fallbackLabKey = (l: any) => String(l.id || l.labId || l.title || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
    const existingIds = new Set(allEnrolledMappedLabs.map(fallbackLabKey));
    const existingFamilies = new Set(
      allEnrolledMappedLabs.map((lab) => labFamily(lab.id || lab.labId, lab.title, lab.courseName, lab.courseCode, lab.mappedLabTitle))
    );

    // Tokens bought for a university-assigned lab top up that course card instead of adding a duplicate card.
    purchasedLabsList.forEach((pLab) => {
      const pId = fallbackLabKey(pLab);
      const pFamily = labFamily(pLab.id || pLab.labId, pLab.title, pLab.courseName);
      if (existingFamilies.has(pFamily)) return;
      if (!existingIds.has(pId)) {
        existingIds.add(pId);
        combined.push(pLab);
      }
    });

    return combined.map(tagLabWithAccess);
  }, [labs, isDirectUser, hasCourseFilter, semesterCourses, allEnrolledMappedLabs, purchasedLabsList, transactions, user, accessLabs, accessByKey, labWallets]);

  // Only keep purchased or university-assigned labs (or an active running session) in My Labs.
  const { purchasedLabs } = useMemo(() => {
    const purchased: any[] = [];

    (displayLabs || []).forEach((lab: any) => {
      const remainingToks = Number(lab.remainingTokens ?? lab.availableTokens ?? lab.tokens ?? 0);
      const isRunningSession = isLabActive(lab);
      const hasTokensAvailable = remainingToks > 0;
      const isEligiblePurchased = Boolean(
        lab.isPurchased ||
        lab.accessType === 'personal' ||
        lab.isUniversity ||
        lab.accessType === 'university' ||
        // FREE labs need no purchase record to appear in My Labs.
        lab.isFree
      );

      if (isEligiblePurchased || hasTokensAvailable || isRunningSession) {
        purchased.push(lab);
      }
    });

    return { purchasedLabs: purchased };
  }, [displayLabs, activeSession]);

  const getLabId = (lab: any) => lab?.id || lab?.labId || lab?.LabId || lab?.labCode || lab?.LabCode || lab?._id || '';

  const handlePurchaseTokens = (labId: string) => {
    const lab = displayLabs.find(l => getLabId(l) === labId) || labs.find(l => getLabId(l) === labId);
    const targetLabId = lab ? getLabId(lab) : labId;
    setSelectedTokenLabId(targetLabId);
    setSelectedTokenLabTitle(lab?.title || lab?.name || targetLabId);
    setTokenPackagesModalOpen(true);
  };

  const handleStartLab = async (labId: string) => {
    if (!labId) {
      toast.error('Cannot start lab: labId is missing or invalid');
      return;
    }

    if (!user) {
      toast.error('Please sign in to start a lab session');
      navigate({ to: '/sign-in' });
      return;
    }

    const lab = displayLabs.find(l => getLabId(l) === labId) || labs.find(l => getLabId(l) === labId);
    if (!lab) return;

    const virtualRoute = getVirtualLabRoute(lab);
    clearStartError();

    const isAdmin = user.role?.includes('Super Admin') || user.role?.includes('Tenant Admin');
    const isPersonalLab = (lab as any)?.accessType === 'personal' || (lab as any)?.isPurchased;
    const isUniversityLab = (lab as any)?.isUniversity || (lab as any)?.accessType === 'university';

    const remainingTokens = Number((lab as any)?.remainingTokens ?? (lab as any)?.availableTokens ?? (lab as any)?.tokens ?? 0);

    // FREE labs start without tokens. This only decides whether to ask for a purchase; the backend
    // re-checks FREE/PAID from the database and refuses a PAID lab without tokens.
    const isFreeLab = Boolean(lab?.isFree);
    const canStartLab = isAdmin || isFreeLab || remainingTokens > 0;

    if (!canStartLab) {
      setSelectedTokenLabId(labId);
      setSelectedTokenLabTitle(lab.title || lab.name || labId);
      setTokenPackagesModalOpen(true);
      setShowDirectPurchaseModal({
        ...lab,
        userLabCredits: remainingTokens,
      });
      toast.error('No tokens available for this lab. Please purchase tokens to start.');
      return;
    }

    // Free maths lab: the simulations run in the browser, so open the list directly. No session is
    // created, so there is no loading screen, timer or block on starting another lab.
    if (isFreeLab && virtualRoute === '/student/math-lab') {
      navigate({ to: virtualRoute });
      return;
    }

    // AWS console labs (kind "aws-console") run in a leased AWS account, not a container:
    // they have their own lab page (start, console link, tasks, timer).
    if ((lab as any)?.kind === 'aws-console') {
      navigate({ to: '/admin/compute/aws', search: { labType: labId } as any });
      return;
    }

    if (activeSession && activeSession.labId !== labId) {
      setShowWarningModal(true);
      return;
    }

    const isDotnet = labId.toLowerCase().includes('dotnet') ||
      lab.category?.toLowerCase().includes('dotnet') ||
      lab.title?.toLowerCase().includes('.net');

    if (isDotnet) {
      setSelectedDotnetLabId(labId);
      setShowDotnetModal(true);
      return;
    }

    const defaultCred = labId.toLowerCase().includes('dbms') ? 90 : (labId.toLowerCase().includes('dotnet') ? 80 : 60);
    const effectiveTokens = remainingTokens > 0 ? remainingTokens : defaultCred;

    const academicCtx = isUniversityLab ? {
      programId: programIdQuery,
      semesterId: semesterFilterQuery,
      courseCode: (lab as any).courseCode,
      practicalCredit: effectiveTokens,
    } : undefined;

    const session = await startLab(labId, 1, undefined, academicCtx, effectiveTokens);
    if (session?.sessionId) {
      if (virtualRoute) {
        navigate({ to: virtualRoute as any, search: { labId, sessionId: session.sessionId } as any });
      } else {
        navigate({ to: `/admin/compute/rdp`, search: { labId, sessionId: session.sessionId } });
      }
    }
  };

  const handleConfirmDotnetLab = async (subtype: 'console' | 'mvc') => {
    setShowDotnetModal(false);
    const labId = selectedDotnetLabId;
    if (!labId) return;
    setSelectedDotnetLabId(null);

    const lab = displayLabs.find(l => getLabId(l) === labId) || labs.find(l => getLabId(l) === labId);
    const isAdmin = Boolean(user?.role?.includes('Super Admin') || user?.role?.includes('Tenant Admin'));
    const remainingTokens = Number((lab as any)?.remainingTokens ?? (lab as any)?.availableTokens ?? (lab as any)?.tokens ?? 0);

    if (!isAdmin && !lab?.isFree && remainingTokens <= 0) {
      toast.error('No tokens available for this lab. Please purchase tokens to start.');
      handlePurchaseTokens(labId);
      return;
    }

    const isUniversityLab = (lab as any)?.isUniversity || (lab as any)?.accessType === 'university';
    const effectiveTokens = remainingTokens > 0 ? remainingTokens : 80;

    const academicCtx = isUniversityLab ? {
      programId: programIdQuery,
      semesterId: semesterFilterQuery,
      courseCode: (lab as any)?.courseCode,
      practicalCredit: effectiveTokens,
    } : undefined;

    const session = await startLab(labId, 1, subtype, academicCtx, effectiveTokens);
    if (session?.sessionId) {
      navigate({ to: `/admin/compute/rdp`, search: { labId, sessionId: session.sessionId } });
    }
  };

  // Lab Catalogue "Start Lab" on a FREE lab opens My Labs with ?startLab=<labId>. Start it once,
  // after the backend access list has confirmed the lab is free (a PAID lab is only shown).
  const startLabQuery = String((searchParams as { startLab?: string }).startLab || '');
  const autoStartedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!startLabQuery || autoStartedRef.current === startLabQuery || !accessLabs || !user) return;
    autoStartedRef.current = startLabQuery;
    const lab = displayLabs.find((l) => labKey(getLabId(l)) === labKey(startLabQuery));
    navigate({ to: '/student/my-labs', search: {} as never, replace: true });
    // One-off start requested by the catalogue (guarded by autoStartedRef), not derived state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (lab?.isFree) handleStartLab(getLabId(lab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLabQuery, accessLabs, displayLabs, user]);

  const handleStopLabConfirm = async () => {
    if (!pendingStop) return;
    const { sessionId, labId } = pendingStop;
    setShowStopModal(false);

    try {
      await stopLab(sessionId, labId);
      await loadActiveSession();
      await fetchStudentLabTokens();
      await fetchTransactions();
      await loadLabs();
    } catch (err) {
      console.error('Failed to stop lab:', err);
    } finally {
      setPendingStop(null);
    }
  };

  const handleStopLabClick = (labId: string) => {
    if (activeSession) {
      const targetSessionId = activeSession.sessionId || (activeSession as any).SessionId;
      const targetLabId = activeSession.labId || labId;
      if (targetSessionId) {
        setPendingStop({ sessionId: targetSessionId, labId: targetLabId });
        setShowStopModal(true);
      }
    }
  };

  const handleResumeLab = (labId: string) => {
    if (activeSession) {
      const targetSessionId = activeSession.sessionId || (activeSession as any).SessionId;
      const targetLabId = activeSession.labId || labId;
      const targetLab = displayLabs.find(l => getLabId(l) === targetLabId) || labs.find(l => getLabId(l) === targetLabId);
      const virtualRoute = getVirtualLabRoute(targetLab || { id: targetLabId });
      if (targetSessionId) {
        if (virtualRoute) {
          navigate({ to: virtualRoute as any, search: { labId: targetLabId, sessionId: targetSessionId } as any });
        } else {
          navigate({ to: `/admin/compute/rdp`, search: { labId: targetLabId, sessionId: targetSessionId } });
        }
      }
    } else {
      console.log('No active session found locally to resume.');
    }
  };

  const handleViewDetails = (id: string) => {
    setDetailsLabId(id);
  };

  // Catalog filters (level / category / kind), retired labs hidden, sorted by level then title.
  const filteredDisplayLabs = useMemo(() => applyCatalogFilters(displayLabs, catalogFilters), [displayLabs, catalogFilters]);
  const filteredPurchasedLabs = useMemo(() => applyCatalogFilters(purchasedLabs, catalogFilters), [purchasedLabs, catalogFilters]);

  const groupLabsByCategory = (items: any[]) => {
    const orderByName = new Map<string, number>();
    categories.forEach((c) => orderByName.set(c.categoryName, Number(c.displayOrder) || 0));

    const groups = new Map<string, { title: string; order: number; labs: any[] }>();
    const uncategorized: any[] = [];

    items.forEach((lab) => {
      const catName = lab.categoryName ? String(lab.categoryName).trim() : '';
      if (!catName) {
        uncategorized.push(lab);
        return;
      }
      if (!groups.has(catName)) {
        groups.set(catName, {
          title: catName,
          order: lab.categoryDisplayOrder ?? orderByName.get(catName) ?? 999,
          labs: [],
        });
      }
      groups.get(catName)!.labs.push(lab);
    });

    const sorted = Array.from(groups.values()).sort(
      (a, b) => a.order - b.order || a.title.localeCompare(b.title)
    );
    if (uncategorized.length > 0) {
      sorted.push({ title: 'Uncategorized', order: Number.MAX_SAFE_INTEGER, labs: uncategorized });
    }
    return sorted;
  };

  const groupedPurchasedLabs = useMemo(
    () => groupLabsByCategory(filteredPurchasedLabs),
    [filteredPurchasedLabs, categories]
  );
  const groupedDisplayLabs = useMemo(
    () => groupLabsByCategory(filteredDisplayLabs),
    [filteredDisplayLabs, categories]
  );

  const completedLabIds = useMemo(() => {
    const uid = String(user?.userId || user?.email || '');
    return new Set(getSavedLabActivities(uid).filter((a) => a.status === 'Completed').map((a) => a.id));
  }, [user]);
  const detailsLab = useMemo(
    () => (detailsLabId ? displayLabs.find((l) => getLabId(l) === detailsLabId) || labs.find((l) => getLabId(l) === detailsLabId) || null : null),
    [detailsLabId, displayLabs, labs]
  );

  return (
    <>
      <Header className="justify-between bg-white dark:bg-card border-b border-border/40 px-6 h-16">
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 text-sm text-muted-foreground font-medium">
            <span>Student Portal</span>
            <span className="text-border">/</span>
            <span className="text-red-500 font-semibold">
              {semesterFilterQuery ? `Semester ${semesterFilterQuery} Course Labs` : 'My Labs'}
            </span>
          </div>
        </div>
      </Header>

      <Main className="bg-[#f8fafc] dark:bg-background min-h-[calc(100vh-4rem)]">
        <div className="w-full px-4 md:px-6 xl:px-10 py-6 space-y-6 max-w-[1600px] mx-auto">

          {hasCourseFilter ? (
            <div className="mb-8">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1">
                <FlaskConical className="h-4 w-4" />
                <span>Course Practical Labs</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-3">
                <span>{semesterFilterQuery ? `Semester ${semesterFilterQuery} Labs` : 'Course Labs'}</span>
                <Badge variant="outline" className="text-xs font-semibold bg-red-50 text-red-700 border-red-200">
                  {displayLabs.length} Course Lab(s)
                </Badge>
              </h1>
              <p className="text-slate-500 text-sm mt-1.5 max-w-2xl">
                Practical virtual lab environments assigned to your academic courses{semesterFilterQuery ? ` for Semester ${semesterFilterQuery}` : ''}.
              </p>
            </div>
          ) : (
            <MyLabsHeader labs={displayLabs} activeSession={activeSession} user={user} />
          )}

          {startError && (
            <Alert variant="destructive" className="mb-6 bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-900/50 dark:text-red-300 flex items-start justify-between">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <AlertTitle>Start Error</AlertTitle>
                  <AlertDescription>{startError}</AlertDescription>
                </div>
              </div>
              <div className="flex items-center gap-2 ml-4 shrink-0">
                {startError.toLowerCase().includes('active lab session') && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await stopLab(activeSession?.sessionId || 'active', activeSession?.labId || '');
                        clearStartError();
                        await loadActiveSession();
                      } catch (e) {
                        clearStartError();
                      }
                    }}
                    className="text-xs font-semibold px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded transition-colors shadow-sm"
                  >
                    Force Stop & Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearStartError}
                  className="text-xs font-semibold px-2.5 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded transition-colors shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive" className="mb-6 bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-900/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {(isLoading || isCoursesLoading || isEnrolledLabsLoading) && displayLabs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-red-500 mb-4" />
              <p className="text-muted-foreground font-medium">Loading your assigned course labs...</p>
            </div>
          ) : (
            <>
              {/* Only show active labs section if not filtering by semester, and if there are running sessions */}
              {!hasCourseFilter && activeLabs.length > 0 && (
                <ActiveLabs labs={activeLabs} onResume={handleResumeLab} />
              )}

              <div className="mt-6">
                <LabCatalogFilters labs={isDirectUser && !hasCourseFilter ? purchasedLabs : displayLabs} levels={levels} value={catalogFilters} onChange={setCatalogFilters} />
                {isDirectUser && !hasCourseFilter ? (
                  // Direct External Student: Show only Purchased / Assigned Labs (never unpurchased catalog)
                  <div className="space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-border/40">
                      <div>
                        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          Purchased Labs
                          <Badge variant="outline" className="text-xs font-semibold bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800">
                            {filteredPurchasedLabs.length}
                          </Badge>
                        </h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Your purchased or assigned virtual laboratories.
                        </p>
                      </div>
                    </div>

                    {filteredPurchasedLabs.length > 0 ? (
                      <div className="space-y-8">
                        {groupedPurchasedLabs.map((group) => (
                          <div key={group.title} className="space-y-4">
                            <div className="flex items-center justify-between border-b border-border/50 pb-2">
                              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                                {group.title}
                              </h3>
                              <span className="text-xs font-semibold text-muted-foreground">
                                {group.labs.length} Lab{group.labs.length === 1 ? '' : 's'}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5 lg:gap-6">
                              {group.labs.map((lab: any) => (
                                <LabCard
                                  key={lab.id}
                                  lab={lab}
                                  onStart={handleStartLab}
                                  onResume={handleResumeLab}
                                  onStop={handleStopLabClick}
                                  onDetails={handleViewDetails}
                                  onPurchase={handlePurchaseTokens}
                                  activeSession={isLabActive(lab) ? activeSession : undefined}
                                  elapsedTime={isLabActive(lab) ? elapsedTime || undefined : undefined}
                                  isStarting={startingLabId === lab.id}
                                  isStopping={stoppingLabId === lab.id}
                                  userCredits={user?.credits}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-12 bg-white dark:bg-card rounded-xl border border-dashed border-border/60 text-center px-4">
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No Purchased Labs</p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                          You have not purchased tokens for any labs yet. Visit Lab Catalogue to get started.
                        </p>
                        <button
                          type="button"
                          onClick={() => navigate({ to: '/student/lab-catalogue' })}
                          className="mt-4 text-xs font-semibold px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors"
                        >
                          Browse Lab Catalogue
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  // University LMS Student (or Semester Filter View): Standard unified grid
                  filteredDisplayLabs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 bg-white dark:bg-card rounded-xl border border-dashed border-border/60">
                      <BookOpen className="h-10 w-10 text-muted-foreground mb-4 opacity-50" />
                      <h3 className="text-lg font-bold text-foreground">No Course Labs Found</h3>
                      <p className="text-muted-foreground text-sm mt-1 text-center max-w-md">
                        {semesterNotice || (semesterFilterQuery ? `No practical courses were found for Semester ${semesterFilterQuery}.` : 'No assigned virtual labs found for your courses.')}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-8">
                      {groupedDisplayLabs.map((group) => (
                        <div key={group.title} className="space-y-4">
                          <div className="flex items-center justify-between border-b border-border/50 pb-2">
                            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                              {group.title}
                            </h3>
                            <span className="text-xs font-semibold text-muted-foreground">
                              {group.labs.length} Lab{group.labs.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5 lg:gap-6">
                            {group.labs.map((lab: any, idx: number) => (
                              <LabCard
                                key={`${lab.courseCode || 'course'}-${lab.id || idx}`}
                                lab={lab}
                                onStart={handleStartLab}
                                onResume={handleResumeLab}
                                onStop={handleStopLabClick}
                                onDetails={handleViewDetails}
                                onPurchase={handlePurchaseTokens}
                                activeSession={isLabActive(lab) ? activeSession : undefined}
                                elapsedTime={isLabActive(lab) ? elapsedTime || undefined : undefined}
                                isStarting={startingLabId === lab.id}
                                isStopping={stoppingLabId === lab.id}
                                userCredits={user?.credits}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </Main>

      <LabDetailsDialog
        lab={detailsLab}
        allLabs={labs}
        completedLabIds={completedLabIds}
        open={Boolean(detailsLab)}
        onOpenChange={(open) => !open && setDetailsLabId(null)}
        onSelectLab={(id) => setDetailsLabId(id)}
        onStart={handleStartLab}
        onPurchase={handlePurchaseTokens}
        isStarting={Boolean(detailsLab && startingLabId === detailsLab.id)}
        hasActiveSession={Boolean(detailsLab && isLabActive(detailsLab))}
      />

      {/* Warning Modal */}
      <ConfirmDialog
        open={showWarningModal}
        onOpenChange={setShowWarningModal}
        handleConfirm={() => setShowWarningModal(false)}
        title="Active Session Found"
        desc="You already have an active lab session. Please stop the current lab before starting a new one."
        confirmText="OK"
        cancelBtnText="Close"
      />

      {/* Stop Modal */}
      <ConfirmDialog
        open={showStopModal}
        onOpenChange={setShowStopModal}
        handleConfirm={handleStopLabConfirm}
        title="Stop Lab Session?"
        desc="Are you sure you want to stop this lab? This action will terminate the running environment."
        confirmText="Stop Lab"
        cancelBtnText="Cancel"
      />

      {/* Timeout Modal */}
      <SessionTimeoutModal
        session={activeSession}
      />

      {/* Dotnet Project Selection Modal */}
      <DotnetSelectionModal
        open={showDotnetModal}
        onOpenChange={setShowDotnetModal}
        onConfirm={handleConfirmDotnetLab}
      />

      {/* Purchase Credit Requirement Modal */}
      <PurchaseCreditModal
        open={Boolean(showDirectPurchaseModal)}
        onOpenChange={(open) => !open && setShowDirectPurchaseModal(null)}
        lab={showDirectPurchaseModal}
        userCredits={showDirectPurchaseModal?.userLabCredits ?? 0}
        onPurchase={() => {
          const target = showDirectPurchaseModal;
          setShowDirectPurchaseModal(null);
          if (target) {
            const targetLabId = getLabId(target);
            setSelectedTokenLabId(targetLabId);
            setSelectedTokenLabTitle(target.title || target.name || targetLabId);
            setTokenPackagesModalOpen(true);
          }
        }}
      />

      <TenMinuteWarningModal />
      <ExtendSessionModal
        walletBalance={user?.credits ?? 0}
        onPurchaseCredits={() => navigate({ to: '/student/credit-wallet' })}
      />

      <TokenPackagesModal
        open={tokenPackagesModalOpen}
        onOpenChange={setTokenPackagesModalOpen}
        targetLabId={selectedTokenLabId}
        labTitle={selectedTokenLabTitle}
      />
    </>
  );
}
