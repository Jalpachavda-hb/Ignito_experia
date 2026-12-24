import React, { useEffect, useRef, useState } from 'react';
import { Editor, loader } from '@monaco-editor/react';
import { registerLogoutCleanup } from '@/lib/client-session-cleanup';
import { suggestsSessionGone } from './sessionEnd';
import { modelPathFor } from './editorModels';
import { diagnosticsOf, formatRunDiagnostic, isBuildFailure, runOutcomeOf, runStatusLabel, type RunDiagnostic, type RunOutcome } from './consoleRun';
import { useLocation } from '@tanstack/react-router';
import { toast } from 'sonner';
import { fetchFileContent, fetchFiles, runFile, saveFile, deleteFile, renamePath, startAndroidBuild, fetchAndroidBuildStatus, switchDotnetSubtype } from '../../services/ideService';
import {
  File, Code2, Plus, Upload, Play, Save,
  Trash2, X, FileJson, FileText, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Download, ArrowLeft, Power, MonitorPlay, Database, Terminal as TerminalIcon,
  Folder, FolderOpen, RotateCw, RotateCcw, Globe, Pencil, Copy, Check, CheckCircle2, XCircle, Coins, Clock, Sparkles, ExternalLink, MoreVertical, LineChart, Maximize2, Minimize2,
  AlertTriangle, Loader2
} from 'lucide-react';
import { useLabStore } from '@/stores/labStore';
import { useAuthStore } from '@/stores/auth-store';
import { useLabTokenStore } from '@/stores/labTokenStore';
import { useLabSessionStore } from '@/stores/labSessionStore';
import { resolveApiRelativeUrl } from '@/config/env';
import { TestingWorkspace } from './TestingWorkspace';
import {
  FileSaveQueue, EditVersions, canApplyLoadedContent, mergeRefreshedFiles, canDiscardLocalState,
  WorkspaceListTracker, deriveWorkspaceStatus, canModifyWorkspace, initializingPollDelay, INITIALIZING_GIVE_UP_MS,
} from './workspaceSync';
import { SeleniumExecutionDialog } from '@/components/SeleniumExecutionDialog';
import { useMvcRuntime } from './useMvcRuntime';
import { MvcOutputPanel } from './MvcOutputPanel';
import { MvcFinalView } from './MvcFinalView';
import { actionProgressLabel } from './mvcRuntime';
import Terminal from './Terminal';
import {
  canonicalFrontendLabType,
  detectLanguage,
  getDefaultStarterContent,
  getLabExtensionRules,
  getMultiLanguageOptions,
  isValidLabFileName,
  resolveRunTarget,
  supportsInteractiveConsoleStdin,
} from './labLanguageConfig';

export const PythonIcon = ({ className = "w-4 h-4 shrink-0" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 110 110" fill="none">
    <path d="M54.5 5C27.2 5 28.9 16.8 28.9 16.8L28.9 29.1L55.5 29.1L55.5 32.8L18.3 32.8C18.3 32.8 5 31.3 5 58.6C5 85.9 16.7 84.4 16.7 84.4L23.7 84.4L23.7 74.2C23.7 74.2 23.3 62 35.8 62L62.4 62C62.4 62 74.2 62.4 74.2 50.8L74.2 16.8C74.2 16.8 75.4 5 54.5 5ZM40.1 13.9C43.2 13.9 45.7 16.4 45.7 19.5C45.7 22.6 43.2 25.1 40.1 25.1C37 25.1 34.5 22.6 34.5 19.5C34.5 16.4 37 13.9 40.1 13.9Z" fill="#387EB8"/>
    <path d="M55.5 105C82.8 105 81.1 93.2 81.1 93.2L81.1 80.9L54.5 80.9L54.5 77.2L91.7 77.2C91.7 77.2 105 78.7 105 51.4C105 24.1 93.3 25.6 93.3 25.6L86.3 25.6L86.3 35.8C86.3 35.8 86.7 48 74.2 48L47.6 48C47.6 48 35.8 47.6 35.8 59.2L35.8 93.2C35.8 93.2 34.6 105 55.5 105ZM69.9 96.1C66.8 96.1 64.3 93.6 64.3 90.5C64.3 87.4 66.8 84.9 69.9 84.9C73 84.9 75.5 87.4 75.5 90.5C75.5 93.6 73 96.1 69.9 96.1Z" fill="#FFE052"/>
  </svg>
);

export const CsvIcon = ({ className = "w-4 h-4 shrink-0" }: { className?: string }) => (
  <div className={`${className} rounded bg-emerald-600 flex items-center justify-center text-[10px] font-black text-white`}>
    #
  </div>
);

// Editor models are scoped to the lab session (modelPathFor) and disposed on sign-out, on a
// session change and when the editor unmounts: no student's text can show up in another session.
const disposeAllMonacoModels = () => {
  try {
    type MonacoModels = { editor?: { getModels?: () => Array<{ dispose: () => void }> } };
    const monaco = (loader as unknown as { __getMonacoInstance?: () => MonacoModels | null }).__getMonacoInstance?.();
    monaco?.editor?.getModels?.().forEach((m) => m.dispose());
  } catch {
    /* Monaco not loaded yet: nothing to dispose */
  }
};
registerLogoutCleanup(disposeAllMonacoModels);

// Output text: keep the program's line breaks, wrap long lines (no sideways scrolling).
const OUTPUT_PRE_CLASS = 'font-mono text-xs sm:text-sm whitespace-pre-wrap wrap-anywhere leading-relaxed select-text m-0 font-normal';

const getFileIcon = (fileName: string) => {
  const base = (fileName || '').split('/').pop()?.toLowerCase() || '';
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) {
    return <TerminalIcon className="text-sky-500 w-4 h-4 shrink-0" />;
  }
  if (base === 'jenkinsfile' || base === 'makefile') {
    return <Code2 className="text-amber-500 w-4 h-4 shrink-0" />;
  }
  const ext = base.includes('.') ? base.split('.').pop() : '';
  switch (ext) {
    case 'py': case 'ipynb': return <PythonIcon className="w-4 h-4 shrink-0" />;
    case 'csv': return <CsvIcon className="w-4 h-4 shrink-0" />;
    case 'txt': case 'md': case 'log': return <FileText className="text-slate-400 w-4 h-4 shrink-0" />;
    case 'js': case 'jsx': case 'mjs': case 'cjs': return <Code2 className="text-[#F7DF1E] w-4 h-4 shrink-0" />;
    case 'ts': case 'tsx': return <Code2 className="text-[#3178C6] w-4 h-4 shrink-0" />;
    case 'html': return <Code2 className="text-orange-500 w-4 h-4 shrink-0" />;
    case 'css': case 'scss': return <Code2 className="text-blue-400 w-4 h-4 shrink-0" />;
    case 'java': return <Code2 className="text-[#007396] w-4 h-4 shrink-0" />;
    case 'c': case 'h': return <Code2 className="text-blue-600 w-4 h-4 shrink-0" />;
    case 'cpp': case 'cc': case 'cxx': case 'hpp': return <Code2 className="text-indigo-500 w-4 h-4 shrink-0" />;
    case 'cs': return <Code2 className="text-[#68217A] w-4 h-4 shrink-0" />;
    case 'cshtml': return <Code2 className="text-[#512BD4] w-4 h-4 shrink-0" />;
    case 'php': return <Code2 className="text-[#777BB4] w-4 h-4 shrink-0" />;
    case 'dart': return <Code2 className="text-[#0175C2] w-4 h-4 shrink-0" />;
    case 'r': return <LineChart className="text-[#276DC3] w-4 h-4 shrink-0" />;
    case 'm': return <LineChart className="text-amber-600 w-4 h-4 shrink-0" />;
    case 'sql': return <Database className="text-sky-600 w-4 h-4 shrink-0" />;
    case 'json': return <FileJson className="text-amber-500 w-4 h-4 shrink-0" />;
    case 'xml': return <Code2 className="text-orange-400 w-4 h-4 shrink-0" />;
    case 'yml': case 'yaml': return <FileText className="text-rose-400 w-4 h-4 shrink-0" />;
    case 'tf': case 'tfvars': case 'hcl': return <Code2 className="text-violet-500 w-4 h-4 shrink-0" />;
    case 'gradle': case 'groovy': return <Code2 className="text-[#8F56E3] w-4 h-4 shrink-0" />;
    case 'properties': case 'ini': case 'conf': case 'cfg': case 'env': case 'dockerignore': return <FileText className="text-sky-500 w-4 h-4 shrink-0" />;
    case 'sh': case 'bash': case 'zsh': case 'bats': return <TerminalIcon className="text-emerald-500 w-4 h-4 shrink-0" />;
    case 'parquet': case 'avro': case 'orc': return <Database className="text-emerald-700 w-4 h-4 shrink-0" />;
    default: return <File className="text-slate-400 w-4 h-4 shrink-0" />;
  }
};

interface TreeNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  children?: TreeNode[];
  fileIndex?: number;
}

const buildFileTree = (filesList: any[]) => {
  const root: TreeNode = { name: 'Root', path: '', type: 'folder', children: [] };

  filesList.forEach((file, index) => {
    const cleanPath = file.path.replace(/^\/+/, '');
    const parts = cleanPath.split('/');

    let current = root;
    parts.forEach((part: string, partIdx: number) => {
      const isLast = partIdx === parts.length - 1;
      let child = current.children?.find(c => c.name === part);

      if (!child) {
        child = {
          name: part,
          path: '/' + parts.slice(0, partIdx + 1).join('/'),
          type: isLast ? 'file' : 'folder',
          children: isLast ? undefined : [],
          fileIndex: isLast ? index : undefined
        };
        current.children?.push(child);
      }
      if (!isLast) {
        current = child;
      }
    });
  });

  const sortTree = (node: TreeNode) => {
    if (node.children) {
      node.children.sort((a, b) => {
        if (a.type !== b.type) {
          return a.type === 'folder' ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
      node.children.forEach(sortTree);
    }
  };
  sortTree(root);
  return root.children || [];
};

const PYTHON_STARTER = `# Welcome to Python Lab
# Write your Python code here

def greet(name):
    print(f"Hello, {name}!")

# Take user input
name = input("Enter your name: ")
greet(name)

print("Program completed!")
`;

const needsConsoleInput = (code: string) =>
  /Console\.ReadLine\s*\(/.test(code) ||
  /Console\.Read\s*\(/.test(code) ||
  /input\s*\(/.test(code) ||
  /raw_input\s*\(/.test(code) ||
  /sys\.stdin\b/.test(code) ||
  /Scanner\b/.test(code) ||
  /\.next(Int|Line|Double|Float|Long|Short|Byte|Boolean)?\s*\(/.test(code) ||
  /System\.in/.test(code) ||
  /BufferedReader\b/.test(code);

const countConsoleReads = (code: string) => {
  const readLine = (code.match(/Console\.ReadLine\s*\(/g) || []).length;
  const readChar = (code.match(/Console\.Read\s*\(/g) || []).length;
  const pyInput = (code.match(/(?:input|raw_input)\s*\(/g) || []).length;
  const javaScanner = (code.match(/\.next(Int|Line|Double|Float|Long|Short|Byte|Boolean)?\s*\(/g) || []).length;
  return readLine + readChar + pyInput + javaScanner;
};

export const cleanDotnetOutput = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/An issue was encountered verifying workloads\.?\s*(?:For more information,?\s*run\s*["']?dotnet workload update["']?\.?)?/gi, '')
    .replace(/For more information,?\s*run\s*["']?dotnet workload update["']?\.?/gi, '')
    .split(/\r?\n/)
    .filter((line) => {
      const lower = line.toLowerCase();
      return !lower.includes('verifying workloads') && !lower.includes('dotnet workload update');
    })
    .join('\n')
    .replace(/^[\r\n]+/, '')
    .trimEnd();
};

const extractConsoleOutput = (raw: string) => {
  const marker = '--- PROGRAM OUTPUT ---';
  const idx = raw.indexOf(marker);
  let res = '';
  if (idx === -1) {
    res = raw.replace(/\r?\nRUN_EXIT:\d+\s*$/i, '').replace(/^[\r\n]+/, '').trimEnd();
  } else {
    const body = raw.slice(idx + marker.length);
    const end = body.search(/\r?\nRUN_EXIT:/i);
    res = (end === -1 ? body : body.slice(0, end)).replace(/^[\r\n]+/, '').trimEnd();
  }
  return cleanDotnetOutput(res);
};

// Ensure plot HTML inside the Plot tab iframe and Full Window tab can always scroll both vertically and horizontally.
const normalizePlotHtml = (html: string) => {
  let out = html
    .replace(/overflow:\s*hidden\s*;/gi, 'overflow: auto;')
    .replace(/html,\s*body\s*\{([^}]*?)height:\s*100%\s*;/gi, 'html, body {$1min-height: 100%;');

  const isPlotly = /plotly-graph-div/i.test(out);
  const hasMinWidth = /\.plotly-graph-div\s*\{[^}]*min-width\s*:/i.test(out);
  const extraRules = [
    'html, body { overflow: auto !important; }',
    isPlotly && !hasMinWidth ? '.plotly-graph-div { width: 100% !important; min-width: 900px !important; }' : '',
    '@media (max-width: 720px) { img { max-width: none !important; width: auto; margin: auto; } }',
  ]
    .filter(Boolean)
    .join(' ');
  const styleTag = `<style data-vlab-plot-scroll>${extraRules}</style>`;

  if (!out.includes('data-vlab-plot-scroll')) {
    out = /<\/head>/i.test(out) ? out.replace(/<\/head>/i, `${styleTag}</head>`) : `${styleTag}${out}`;
  }
  return out;
};

const isDotnetMvcPath = (filePath: string, content?: string) => {
  const normalized = (filePath || '').replace(/^\/workspace\//, '').toLowerCase();
  const name = normalized.split('/').pop() || '';
  const code = content || '';
  if (name === 'program.cs') {
    return (
      code.includes('WebApplication.CreateBuilder') ||
      code.includes('AddControllersWithViews') ||
      code.includes('MapControllerRoute') ||
      code.includes('MapControllers')
    );
  }
  return (
    normalized.endsWith('.cshtml') ||
    normalized.endsWith('.html') ||
    name === 'homecontroller.cs' ||
    name === 'apicontroller.cs' ||
    normalized.includes('/controllers/') ||
    normalized.includes('/views/')
  );
};

const isMvcWorkspace = (fileList: any[]) => {
  if (!fileList || fileList.length === 0) return false;
  return fileList.some((f) => {
    const p = (f.path || '').toLowerCase();
    const n = (f.name || '').toLowerCase();
    const c = f.content || '';
    return (
      p.includes('mywebapp') ||
      p.includes('/controllers/') ||
      p.includes('/views/') ||
      n.endsWith('.cshtml') ||
      n === 'homecontroller.cs' ||
      (n === 'program.cs' && isDotnetMvcPath(p, c))
    );
  });
};

const normalizeDotnetUploadName = (fileName: string) => {
  const lower = fileName.toLowerCase();
  if (lower === 'index.html') return 'Index.cshtml';
  if (lower.endsWith('.html')) return fileName.replace(/\.html$/i, '.cshtml');
  return fileName;
};

type ConsoleSessionState = {
  active: boolean;
  code: string;
  output: string;
  stdinLines: string[];
  isRunning: boolean;
  success: boolean;
  error: string | null;
};

const ConsoleInteractivePreview = ({
  session,
  onSubmit,
}: {
  session: ConsoleSessionState;
  onSubmit: (value: string) => void;
}) => {
  const [inputValue, setInputValue] = useState('');
  const outputRef = useRef<HTMLDivElement>(null);
  const hasLoop = /(?:while|for|do)\s*[\s\S]*?(?:Scanner|next|ReadLine|input|hasNext|System\.in|BufferedReader)/.test(session.code || '');
  const readCount = Math.max(countConsoleReads(session.code), needsConsoleInput(session.code) ? 1 : 0);
  const needsInput = !session.isRunning && !session.success && !session.error && (
    session.stdinLines.length === 0 ||
    session.stdinLines.length < readCount ||
    hasLoop
  );

  useEffect(() => {
    outputRef.current?.scrollTo({ top: outputRef.current.scrollHeight, behavior: 'smooth' });
  }, [session.output, session.isRunning]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (session.isRunning) return;
    onSubmit(inputValue);
    setInputValue('');
  };

  const statusLabel = session.isRunning
    ? 'Running...'
    : needsInput
      ? 'Waiting for input...'
      : session.success
        ? 'Execution Succeeded'
        : session.error
          ? 'Execution Failed'
          : 'Console';

  const statusClass = session.isRunning
    ? 'text-white/60'
    : needsInput
      ? 'text-[#f1fa8c]'
      : session.success
        ? 'text-[#50fa7b]'
        : session.error
          ? 'text-[#ff5555]'
          : 'text-white/60';

  return (
    <div className="absolute inset-0 flex flex-col bg-[#1e1e1e]">
      <div className="px-4 py-2 border-b border-[#44475a] shrink-0">
        <span className={`text-[11px] font-bold uppercase tracking-wider ${statusClass}`}>
          {statusLabel}
        </span>
      </div>
      <div
        ref={outputRef}
        className="flex-1 overflow-auto p-4 font-mono text-[13px] text-[#f8f8f2] whitespace-pre-wrap leading-relaxed"
      >
        {cleanDotnetOutput(session.output)}
        {cleanDotnetOutput(session.error || '') && (
          <div className="text-[#ff5555] mt-2">{cleanDotnetOutput(session.error || '')}</div>
        )}
        {session.isRunning && (
          <span className="block mt-2 text-white/40 animate-pulse">Running...</span>
        )}
        {!cleanDotnetOutput(session.output) && !cleanDotnetOutput(session.error || '') && !session.isRunning && (
          <span className="text-white/40">(No output)</span>
        )}
      </div>
      {needsInput && (
        <form onSubmit={handleSubmit} className="border-t border-[#44475a] p-3 flex gap-2 shrink-0 bg-[#252526]">
          <span className="text-[#f8f8f2] font-mono text-sm self-center">&gt;</span>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            className="flex-1 bg-[#282a36] border border-[#44475a] rounded px-3 py-2 text-[#f8f8f2] font-mono text-sm focus:outline-none focus:border-[#dc2626]"
            placeholder="Type input and press Enter"
            autoFocus
          />
          <button
            type="submit"
            className="px-4 py-2 bg-[#dc2626] hover:bg-red-600 text-white text-[10px] font-black uppercase tracking-wider rounded transition-colors"
          >
            Send
          </button>
        </form>
      )}
      {!needsInput && session.stdinLines.length > 0 && session.success && (
        <div className="border-t border-[#44475a] px-4 py-2 text-[10px] text-white/40 uppercase tracking-wider shrink-0">
          Program finished — click RUN to execute again
        </div>
      )}
    </div>
  );
};

const CloudEditor = ({
  session: propSession,
  onStopLab,
  onBack,
  remainingTime,
  // The backend ended this session (tokens exhausted, idle, ...): the editor becomes read-only.
  sessionEnded = false,
  // A lab request failed in a way that may mean the session is gone: ask the page to check now.
  onSessionMaybeEnded,
  // Result of the last save attempt made when the session ended (null = nothing was unsaved).
  onEndSaveResult,
}: any) => {
  const location = useLocation();
  const editorRef = useRef<any>(null);
  // Monaco keeps one text model per file path (keepCurrentModel). A Console/MVC switch must drop
  // them, or a path shared by both projects would show the previous project's text.
  const monacoRef = useRef<any>(null);
  const mountedRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadRequestIdRef = useRef(0);
  const activeFileIndexRef = useRef(-1);
  const filesRef = useRef<any[]>([]);
  const lastSavedContentRef = useRef<Map<string, string>>(new Map());
  const dirtyPathsRef = useRef<Set<string>>(new Set());
  // Per-path edit counter (stale content responses) and per-path ordered save queue.
  const editVersionsRef = useRef(new EditVersions());
  const saveQueueRef = useRef<FileSaveQueue | null>(null);
  const sessionIdRef = useRef('');
  const runInFlightRef = useRef(false);
  const filesLoadedRef = useRef(false);
  // Workspace lifecycle (see workspaceSync.ts): order of list responses, and whether a list from
  // a READY workspace has been applied. New File / Upload stay disabled until it has.
  const listTrackerRef = useRef(new WorkspaceListTracker());
  const [hasReadyList, setHasReadyList] = useState(false);
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const initializingSinceRef = useRef<number | null>(null);
  const creatingFileRef = useRef(false);
  const [fileActionBusy, setFileActionBusy] = useState<null | 'create' | 'upload'>(null);
  const [runPhase, setRunPhase] = useState<'saving' | 'running' | null>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [activeFileIndex, setActiveFileIndex] = useState(-1);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    activeFileIndexRef.current = activeFileIndex;
  }, [activeFileIndex]);
  const [labId, setLabId] = useState(() => {
    // @ts-ignore
    const searchParams = new URLSearchParams(location.search);
    return (searchParams.get('labId') || propSession?.labId || '').toLowerCase();
  });

  const { labWallets, fetchStudentLabTokens } = useLabTokenStore();
  useEffect(() => {
    fetchStudentLabTokens();
    const tokenSyncInterval = setInterval(() => {
      fetchStudentLabTokens();
    }, 20000);
    return () => clearInterval(tokenSyncInterval);
  }, [fetchStudentLabTokens]);

  const { remainingSeconds, activeSession } = useLabSessionStore();

  const cleanEditorLabId = (labId || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
  const activeLabWallet = (labWallets || []).find(w => {
    const wClean = String(w.labId || '').toLowerCase().replace(/^lab-/, '').replace(/-lab$/, '');
    return wClean === cleanEditorLabId || String(w.labId || '').toLowerCase() === String(labId || '').toLowerCase();
  });

  const isSessionRunning = Boolean(
    activeSession && ['running', 'RUNNING', 'expiring_soon', 'EXPIRING_SOON'].includes(activeSession.status)
  );

  let displayTokens = activeLabWallet ? Number(activeLabWallet.remainingTokens || 0) : 0;
  if (isSessionRunning && typeof remainingSeconds === 'number' && remainingSeconds > 0) {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    // 30-Second Rule:
    // If >= 30s remain in the minute (up to 0.5m left, e.g. at 77:50), do NOT cut token for this minute (mins + 1).
    // If < 30s remain (down to 0.5m left, e.g. 77:15), cut token for this minute (mins).
    displayTokens = secs >= 30 ? mins + 1 : mins;
  }

  const labType = propSession?.labType || '';
  const canonicalLab = canonicalFrontendLabType(labId, labType);
  const isAndroid = canonicalLab === 'android' || canonicalLab === 'android-emulator';
  const isDotnet = canonicalLab === 'dotnet';
  const isSelenium =
    labType === 'testing' ||
    labType === 'selenium' ||
    labId === 'testing-lab' ||
    labId === 'testing' ||
    labId.includes('testing') ||
    labId.includes('selenium') ||
    (propSession?.labId || '').toLowerCase().includes('testing') ||
    (propSession?.labId || '').toLowerCase().includes('selenium');
  const isJava = canonicalLab === 'java';
  const isTerminalTabSupported = Boolean(propSession?.sessionId);
  const multiLangOptions = getMultiLanguageOptions(labId, labType);
  const [selectedLang, setSelectedLang] = useState<string>('');

  useEffect(() => {
    if (!multiLangOptions || multiLangOptions.length === 0) {
      if (selectedLang) setSelectedLang('');
      return;
    }
    const active = activeFileIndex >= 0 ? files[activeFileIndex] : null;
    const activeLang = active ? detectLanguage(active.name || '') : '';
    const match = multiLangOptions.find((o) => o.value === activeLang);
    if (match) {
      if (selectedLang !== match.value) setSelectedLang(match.value);
    } else if (!selectedLang || !multiLangOptions.some((o) => o.value === selectedLang)) {
      setSelectedLang(multiLangOptions[0].value);
    }
  }, [activeFileIndex, files, labId, labType]);

  const [seleniumRunState, setSeleniumRunState] = useState<{
    status: 'IDLE' | 'STARTING' | 'CONNECTING' | 'RUNNING' | 'PASSED' | 'FAILED' | 'ERROR' | 'DISCONNECTED';
    browserUrl: string | null;
    logStreamUrl: string | null;
    runId: string | null;
    errorMsg: string | null;
  }>({
    status: 'IDLE',
    browserUrl: null,
    logStreamUrl: null,
    runId: null,
    errorMsg: null
  });

  const [showPreview, setShowPreview] = useState(false);
  const [isPreviewTabActive, setIsPreviewTabActive] = useState(false);
  const [browserTitle, setBrowserTitle] = useState('Ignito VLab Dashboard');
  const [extractedUrl, setExtractedUrl] = useState('http://localhost:5173/login');
  const testingWorkspaceRef = useRef<any>(null);
  const [isSeleniumDialogOpen, setIsSeleniumDialogOpen] = useState(false);
  const [seleniumResolve, setSeleniumResolve] = useState<((mode: 'gui' | 'headless') => void) | null>(null);

  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set(['/workspace', 'workspace', '/workspace/data', 'data']));
  const [selectedFolderPath, setSelectedFolderPath] = useState<string>('/workspace');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);
  const [restrictionMsg, setRestrictionMsg] = useState('');
  const [showRestrictionModal, setShowRestrictionModal] = useState(false);

  const [terminalOutput, setTerminalOutput] = useState<{
    command: string;
    output: string;
    plotHtml?: string | null;
    error?: string | null;
    status: 'idle' | 'running' | 'success' | 'error';
  }>({
    command: '',
    output: '',
    plotHtml: null,
    status: 'idle'
  });
  // Outcome of the last console Run: compiler diagnostics (build failure) and exit code.
  const [lastRun, setLastRun] = useState<{ outcome: RunOutcome; exitCode: number | null; diagnostics: RunDiagnostic[]; compiled: boolean } | null>(null);
  const outputScrollRef = useRef<HTMLDivElement>(null);
  const [outputTab, setOutputTab] = useState<'output' | 'plot' | 'preview' | 'logs' | 'terminal'>('output');
  const [hasOpenedTerminal, setHasOpenedTerminal] = useState(false);
  const [consoleInputValue, setConsoleInputValue] = useState('');
  const [outputWidth, setOutputWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('vlab.ide.outputWidth'));
      return Number.isFinite(saved) && saved >= 260 ? saved : 420;
    } catch (_) {
      return 420;
    }
  });
  const [isOutputCollapsed, setIsOutputCollapsed] = useState<boolean>(false);
  const [isOutputMaximized, setIsOutputMaximized] = useState<boolean>(false);
  const isDraggingOutputRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragStartWidthRef = useRef<number>(420);

  const handleSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingOutputRef.current = true;
    dragStartXRef.current = e.clientX;
    dragStartWidthRef.current = isOutputCollapsed ? 48 : outputWidth;
    setIsOutputCollapsed(false);
    setIsOutputMaximized(false);

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingOutputRef.current) return;
      // Moving mouse left increases output width, moving right decreases output width
      const deltaX = dragStartXRef.current - moveEvent.clientX;
      const minW = 260;
      const maxW = Math.max(300, window.innerWidth - 380);
      const newWidth = Math.max(minW, Math.min(maxW, dragStartWidthRef.current + deltaX));
      setOutputWidth(newWidth);
    };

    const onMouseUp = () => {
      isDraggingOutputRef.current = false;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setOutputWidth((w) => {
        try {
          localStorage.setItem('vlab.ide.outputWidth', String(w));
        } catch (_) {}
        return w;
      });
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleSplitterTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    isDraggingOutputRef.current = true;
    dragStartXRef.current = touch.clientX;
    dragStartWidthRef.current = isOutputCollapsed ? 48 : outputWidth;
    setIsOutputCollapsed(false);
    setIsOutputMaximized(false);

    const onTouchMove = (moveEvent: TouchEvent) => {
      if (!isDraggingOutputRef.current) return;
      const t = moveEvent.touches[0];
      if (!t) return;
      const deltaX = dragStartXRef.current - t.clientX;
      const minW = 260;
      const maxW = Math.max(300, window.innerWidth - 380);
      const newWidth = Math.max(minW, Math.min(maxW, dragStartWidthRef.current + deltaX));
      setOutputWidth(newWidth);
    };

    const onTouchEnd = () => {
      isDraggingOutputRef.current = false;
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      setOutputWidth((w) => {
        try {
          localStorage.setItem('vlab.ide.outputWidth', String(w));
        } catch (_) {}
        return w;
      });
    };

    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Leaving the lab page: no editor text of this session stays in memory.
      disposeAllMonacoModels();
    };
  }, []);

  // Keep chrome-preview tab open after test run so user can inspect browser preview and logs
  useEffect(() => {
    // Tab remains open until user explicitly closes it
  }, [seleniumRunState.status]);

  // Auto-expand all folders when files load for Android
  useEffect(() => {
    if (isAndroid && files.length > 0) {
      const folders = new Set<string>();
      files.forEach(f => {
        const parts = f.path.split('/');
        let currentPath = '';
        for (let i = 1; i < parts.length - 1; i++) {
          currentPath += '/' + parts[i];
          folders.add(currentPath);
        }
      });
      setExpandedFolders(folders);
    }
  }, [files, isAndroid]);

  const toggleFolder = (path: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const startRename = (path: string, currentName: string) => {
    setRenamingPath(path);
    setRenameValue(currentName);
  };

  const cancelRename = () => {
    setRenamingPath(null);
    setRenameValue('');
  };

  const commitRename = async () => {
    if (!sessionId || !renamingPath) return;
    const trimmed = renameValue.trim();
    if (!trimmed) {
      toast.error('Name cannot be empty');
      return;
    }
    if (/[\\/]/.test(trimmed) || trimmed === '.' || trimmed === '..') {
      toast.error('Invalid name');
      return;
    }
    const parent = renamingPath.substring(0, renamingPath.lastIndexOf('/')) || '/workspace';
    const newPath = `${parent}/${trimmed}`;
    if (newPath === renamingPath) {
      cancelRename();
      return;
    }

    setIsRenaming(true);
    try {
      // 1. Optimistically update local files state immediately
      setFiles((prev) => {
        const next = prev.map((f) => {
          if (f.path === renamingPath) {
            return {
              ...f,
              path: newPath,
              name: trimmed,
              language: detectLanguage(trimmed),
            };
          }
          if (f.path.startsWith(renamingPath + '/')) {
            const nextSub = newPath + f.path.slice(renamingPath.length);
            return {
              ...f,
              path: nextSub,
              name: nextSub.split('/').pop() || f.name,
              language: detectLanguage(nextSub.split('/').pop() || f.name),
            };
          }
          return f;
        });
        filesRef.current = next;
        return next;
      });

      setOpenFilePaths((prev) =>
        prev.map((p) => {
          if (p === renamingPath) return newPath;
          if (p.startsWith(renamingPath + '/')) return newPath + p.slice(renamingPath.length);
          return p;
        })
      );
      setLoadedPaths((prev) => {
        const next = new Set<string>();
        prev.forEach((p) => {
          if (p === renamingPath) next.add(newPath);
          else if (p.startsWith(renamingPath + '/')) next.add(newPath + p.slice(renamingPath.length));
          else next.add(p);
        });
        return next;
      });
      setExpandedFolders((prev) => {
        const next = new Set<string>();
        prev.forEach((p) => {
          if (p === renamingPath) next.add(newPath);
          else if (p.startsWith(renamingPath + '/')) next.add(newPath + p.slice(renamingPath.length));
          else next.add(p);
        });
        return next;
      });
      if (selectedFolderPath === renamingPath || selectedFolderPath.startsWith(renamingPath + '/')) {
        setSelectedFolderPath(
          selectedFolderPath === renamingPath
            ? newPath
            : newPath + selectedFolderPath.slice(renamingPath.length)
        );
      }

      if (dirtyPathsRef.current.has(renamingPath)) {
        dirtyPathsRef.current.delete(renamingPath);
        dirtyPathsRef.current.add(newPath);
      }
      if (lastSavedContentRef.current.has(renamingPath)) {
        const c = lastSavedContentRef.current.get(renamingPath);
        lastSavedContentRef.current.delete(renamingPath);
        lastSavedContentRef.current.set(newPath, c ?? '');
      }

      cancelRename();
      await renamePath(renamingPath, newPath, sessionId);
      await handleSync();
      toast.success(`Renamed to ${trimmed}`);
    } catch (err: any) {
      console.error('Rename error:', err);
      toast.error(`Failed to rename: ${err.message || 'Unknown error'}`);
      await handleSync();
    } finally {
      setIsRenaming(false);
    }
  };

  const renderRenameInput = () => (
    <input
      autoFocus
      value={renameValue}
      disabled={isRenaming}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setRenameValue(e.target.value)}
      onBlur={() => { if (!isRenaming) commitRename(); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commitRename();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelRename();
        }
      }}
      className="flex-1 min-w-0 bg-white border border-rose-300 rounded px-1.5 py-0.5 text-xs text-slate-800 outline-none shadow-xs"
    />
  );

  const renderTreeNode = (node: any, depth: number) => {
    const isExpanded = expandedFolders.has(node.path);
    const isFolderSelected = selectedFolderPath === node.path;
    const isEditing = renamingPath === node.path;

    if (node.type === 'folder') {
      return (
        <div key={node.path}>
          <div
            onClick={() => {
              if (isEditing) return;
              toggleFolder(node.path);
              setSelectedFolderPath(node.path);
            }}
            className={`group relative flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-slate-100/80 cursor-pointer transition-colors ${
              isFolderSelected ? 'bg-slate-100 font-semibold' : ''
            }`}
            style={{ paddingLeft: `${depth * 14 + 6}px` }}
          >
            {isExpanded ? (
              <ChevronDown size={14} className="text-slate-400 shrink-0" />
            ) : (
              <ChevronRight size={14} className="text-slate-400 shrink-0" />
            )}
            {isExpanded ? (
              <FolderOpen size={16} className="text-amber-500 fill-amber-400 shrink-0" />
            ) : (
              <Folder size={16} className="text-amber-500 fill-amber-400 shrink-0" />
            )}
            {isEditing ? (
              renderRenameInput()
            ) : (
              <>
                <span
                  className="text-slate-700 text-xs font-semibold truncate min-w-0 flex-1 pr-1"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startRename(node.path, node.name);
                  }}
                  title={node.name}
                >
                  {node.name}
                </span>
                <div className="hidden group-hover:flex absolute right-1.5 top-1/2 -translate-y-1/2 items-center gap-1 bg-white shadow-xs px-1 py-0.5 rounded border border-slate-200">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFolderPath(node.path);
                      setExpandedFolders(prev => {
                        const next = new Set(prev);
                        next.add(node.path);
                        return next;
                      });
                      handleAddFile(node.path);
                    }}
                    className="text-slate-500 hover:text-emerald-600 transition-colors p-0.5 rounded"
                    title={`New file in ${node.name}`}
                  >
                    <Plus size={12} />
                  </button>
                  {node.path !== '/workspace' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        startRename(node.path, node.name);
                      }}
                      className="text-slate-500 hover:text-amber-600 transition-colors p-0.5 rounded"
                      title="Rename folder"
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {isExpanded && node.children?.map((child: any) => renderTreeNode(child, depth + 1))}
        </div>
      );
    } else {
      const i = node.fileIndex;
      const file = files[i];
      if (!file) return null;
      const isActive = activeFileIndex === i;
      return (
        <div
          key={node.path}
          onClick={() => {
            if (isEditing) return;
            if (!openFilePaths.includes(file.path)) {
              if (openFilePaths.length >= 8) {
                toast.error('Maximum of 8 files can be open in the tabs at the same time. Please close some tabs first.');
                return;
              }
              setOpenFilePaths(prev => [...prev, file.path]);
            }
            selectFile(i);
            const parentDir = file.path.substring(0, file.path.lastIndexOf('/'));
            setSelectedFolderPath(parentDir);
          }}
          className={`group relative flex items-center gap-2 py-1.5 px-2.5 my-0.5 rounded-lg cursor-pointer transition-all ${
            isActive
              ? 'bg-[#fee2e2]/80 text-[#e11d48] font-semibold'
              : 'text-slate-700 hover:bg-slate-100/80 font-normal'
          }`}
          style={{ paddingLeft: `${depth * 14 + 18}px` }}
        >
          {getFileIcon(file.name)}
          {isEditing ? (
            renderRenameInput()
          ) : (
            <>
              <span
                className={`text-xs truncate min-w-0 flex-1 pr-1 ${isActive ? 'text-[#e11d48] font-semibold' : 'text-slate-700'}`}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  startRename(file.path, file.name);
                }}
                title={file.name}
              >
                {file.name}
              </span>
              <div className="hidden group-hover:flex absolute right-1.5 top-1/2 -translate-y-1/2 items-center gap-1 bg-white shadow-xs px-1 py-0.5 rounded border border-slate-200">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    startRename(file.path, file.name);
                  }}
                  className="text-slate-400 hover:text-amber-600 transition-colors p-0.5 rounded"
                  title="Rename file"
                >
                  <Pencil size={12} />
                </button>
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!window.confirm(`Are you sure you want to delete ${file.name}?`)) return;
                    if (!sessionId) return;
                    try {
                      setFiles((prev) => {
                        const deletedActive =
                          activeFileIndexRef.current >= 0 &&
                          prev[activeFileIndexRef.current] &&
                          (prev[activeFileIndexRef.current].path === file.path ||
                            prev[activeFileIndexRef.current].path.startsWith(file.path + '/'));
                        const next = prev.filter((f) => f.path !== file.path && !f.path.startsWith(file.path + '/'));
                        filesRef.current = next;
                        if (deletedActive) {
                          setActiveFileIndex(next.length > 0 ? 0 : -1);
                        } else if (activeFileIndexRef.current >= next.length) {
                          setActiveFileIndex(next.length - 1);
                        }
                        return next;
                      });
                      setOpenFilePaths((prev) => prev.filter((p) => p !== file.path && !p.startsWith(file.path + '/')));
                      await deleteFile(file.path, sessionId);
                      await handleSync();
                    } catch (err: any) {
                      console.error('Delete error:', err);
                      toast.error(`Failed to delete file: ${err.message || 'Unknown error'}`);
                    }
                  }}
                  className="text-slate-400 hover:text-rose-600 transition-colors p-0.5 rounded"
                  title="Delete file"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </>
          )}
        </div>
      );
    }
  };

  const { labs, loadLabs } = useLabStore();

  useEffect(() => {
    if (labs.length === 0) {
      loadLabs();
    }
  }, [labs, loadLabs]);



  const [loadedPaths, setLoadedPaths] = useState(new Set<string>());
  const [contentLoadingPath, setContentLoadingPath] = useState<string | null>(null);

  const markPathLoaded = (path: string) => {
    if (!path) return;
    setLoadedPaths((prev) => {
      if (prev.has(path)) return prev;
      const next = new Set(prev);
      next.add(path);
      return next;
    });
  };
  const [isSaving, setIsSaving] = useState(false);
  const typingDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [runningAction, setRunningAction] = useState<'build' | 'run' | null>(null);
  const [dotnetBuildReady, setDotnetBuildReady] = useState(false);
  const isRunning = runningAction !== null;
  const [webPreviewCode, setWebPreviewCode] = useState('');
  const [sessionId, setSessionId] = useState(() => {
    // @ts-ignore
    const searchParams = new URLSearchParams(location.search);
    return propSession?.sessionId || searchParams.get('sessionId') || '';
  });
  sessionIdRef.current = sessionId;

  const getSaveQueue = () => {
    if (!saveQueueRef.current) {
      saveQueueRef.current = new FileSaveQueue(async (path, content) => {
        const sid = sessionIdRef.current;
        if (!sid) throw new Error('No active lab session');
        const meta = filesRef.current.find((f) => f.path === path);
        await saveFile({ name: meta?.name || path.split('/').pop(), language: meta?.language, path, content }, sid);
      }, lastSavedContentRef.current);
    }
    return saveQueueRef.current;
  };

  // Latest content of a file: the live Monaco model for the active file, otherwise the in-memory copy.
  const currentContentOf = (path: string): string | undefined => {
    const activePath = filesRef.current[activeFileIndexRef.current]?.path;
    if (activePath === path && editorRef.current) {
      try {
        return editorRef.current.getValue();
      } catch {
        /* editor disposed */
      }
    }
    const file = filesRef.current.find((f) => f.path === path);
    return typeof file?.content === 'string' ? file.content : undefined;
  };

  // Ordered save of one file; it stays dirty unless the saved text is still what the editor shows.
  const persistFile = async (path: string, content: string) => {
    await getSaveQueue().save(path, content);
    if (currentContentOf(path) === content) dirtyPathsRef.current.delete(path);
  };

  // Save every unsaved file (and the active editor buffer) and wait for the server to confirm.
  const flushDirtyFiles = async () => {
    const activePath = filesRef.current[activeFileIndexRef.current]?.path;
    if (activePath) {
      const live = currentContentOf(activePath);
      if (typeof live === 'string' && lastSavedContentRef.current.get(activePath) !== live && loadedPaths.has(activePath)) {
        dirtyPathsRef.current.add(activePath);
      }
    }
    const pending = [...dirtyPathsRef.current].map(async (path) => {
      const content = currentContentOf(path);
      if (typeof content === 'string') await persistFile(path, content);
    });
    await Promise.all(pending);
  };

  // The backend ended the session: try once to save unsaved edits (bounded), then the editor is
  // read-only. When the lab is already gone the save fails; the text stays visible to copy.
  const endSaveDoneRef = useRef(false);
  useEffect(() => {
    if (!sessionEnded || endSaveDoneRef.current) return;
    endSaveDoneRef.current = true;
    const activePath = filesRef.current[activeFileIndexRef.current]?.path;
    const live = activePath ? currentContentOf(activePath) : undefined;
    const activeChanged = Boolean(activePath && typeof live === 'string' && lastSavedContentRef.current.get(activePath) !== live && loadedPaths.has(activePath));
    if (dirtyPathsRef.current.size === 0 && !activeChanged) {
      onEndSaveResult?.(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('save timed out')), 8000);
    });
    Promise.race([flushDirtyFiles(), timeout])
      .then(() => onEndSaveResult?.('Your latest changes were saved.'))
      .catch(() =>
        onEndSaveResult?.('Your latest changes could not be saved because the lab has already stopped. Copy them from the editor if you need them.'),
      )
      .finally(() => clearTimeout(timer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionEnded]);

  // The lab configuration (session subtype) decides Console vs MVC. The store's activeSession is
  // updated by a Console/MVC switch, so it wins over the (possibly older) prop.
  const configuredSubtype = (activeSession?.dotnetSubtype || propSession?.dotnetSubtype || propSession?.subtype || '').toLowerCase();
  const hasConfiguredSubtype = configuredSubtype === 'mvc' || configuredSubtype === 'console';
  const [currentSubtype, setCurrentSubtype] = useState<string>(() => (hasConfiguredSubtype ? configuredSubtype : 'console'));
  const [isSwitchingSubtype, setIsSwitchingSubtype] = useState(false);
  const [showSwitchConfirmModal, setShowSwitchConfirmModal] = useState(false);
  const [pendingSubtype, setPendingSubtype] = useState<'console' | 'mvc' | null>(null);

  useEffect(() => {
    if (hasConfiguredSubtype) setCurrentSubtype(configuredSubtype);
  }, [configuredSubtype, hasConfiguredSubtype]);

  // Legacy sessions without a configured subtype only: guess from the workspace files.
  useEffect(() => {
    if (!isDotnet || files.length === 0 || hasConfiguredSubtype) return;
    const isMvc = isMvcWorkspace(files);
    const expected = isMvc ? 'mvc' : 'console';
    if (currentSubtype !== expected) {
      console.log(`[Editor] Auto-detected .NET subtype from workspace files: ${expected} (was: ${currentSubtype})`);
      setCurrentSubtype(expected);
    }
  }, [files, isDotnet, currentSubtype, hasConfiguredSubtype]);

  // ASP.NET Core MVC: Build / Run workflow (separate from the console Run); Run shows the website.
  const isMvcLab = isDotnet && currentSubtype === 'mvc';
  const mvc = useMvcRuntime({ sessionId, enabled: isMvcLab, saveAll: flushDirtyFiles });

  // Errors tab: open the file of a compiler diagnostic and put the cursor on its line.
  const openDiagnostic = async (relPath: string, line: number | null, column: number | null) => {
    const wanted = relPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const idx = filesRef.current.findIndex((f) => {
      const p = String(f.path || '').replace(/^\/workspace\//, '').toLowerCase();
      return p === wanted || p.endsWith(`/${wanted}`);
    });
    if (idx < 0) {
      toast.info(`${relPath} is not shown in the file tree.`);
      return;
    }
    const target = filesRef.current[idx];
    if (!openFilePaths.includes(target.path)) {
      if (openFilePaths.length >= 8) {
        toast.error('Maximum of 8 files can be open in the tabs at the same time. Please close some tabs first.');
        return;
      }
      setOpenFilePaths((prev) => [...prev, target.path]);
    }
    await selectFile(idx);
    if (line) {
      // The editor model switches after the content is in place.
      setTimeout(() => {
        try {
          editorRef.current?.revealLineInCenter(line);
          editorRef.current?.setPosition({ lineNumber: line, column: column || 1 });
          editorRef.current?.focus();
        } catch {
          /* editor not mounted */
        }
      }, 150);
    }
  };

  const handleRequestSubtypeSwitch = (target: 'console' | 'mvc') => {
    if (isSwitchingSubtype || isRunning || mvc.busy || sessionEnded) return;
    if (currentSubtype === target) return;
    setPendingSubtype(target);
    setShowSwitchConfirmModal(true);
  };

  const handleConfirmSubtypeSwitch = async () => {
    if (!pendingSubtype || !sessionId || isSwitchingSubtype) return;
    const target = pendingSubtype;
    setShowSwitchConfirmModal(false);
    setIsSwitchingSubtype(true);
    const loadingToast = toast.loading(`Switching to .NET ${target === 'mvc' ? 'MVC Web App' : 'Console App'}...`);

    try {
      // Unsaved edits belong to the project being left: save them there first, so nothing is
      // lost and nothing can be written into the other project after the switch.
      try {
        await flushDirtyFiles();
      } catch (saveErr: any) {
        toast.dismiss(loadingToast);
        toast.error(`Your changes could not be saved, so the project was not switched: ${saveErr?.message || 'save failed'}`);
        return;
      }
      const res = await switchDotnetSubtype(sessionId, target);
      if (res && (res.success || res.files)) {
        setCurrentSubtype(target);
        if (activeSession) {
          useLabSessionStore.setState({
            activeSession: { ...activeSession, dotnetSubtype: target }
          });
        }
        resetEditorState();
        mvc.setMode('code');
        // Drop every cached editor model of the previous project (see monacoRef).
        try {
          monacoRef.current?.editor?.getModels?.().forEach((m: any) => m.dispose());
        } catch (_) {}
        if (res.files && Array.isArray(res.files) && res.files.length > 0) {
          // The backend listed the new project after the container confirmed the switch.
          setFiles(res.files);
          filesRef.current = res.files;
          filesLoadedRef.current = true;
          setServerReady(true);
          setHasReadyList(true);
          // Open the new project's own Program.cs (MVC: MyWebApp/Program.cs, Console: Program.cs).
          const byName = (re: RegExp) => res.files.findIndex((f: any) => re.test(String(f.name || '')));
          let preferredFileIdx = byName(/^program\.cs$/i);
          if (preferredFileIdx < 0) preferredFileIdx = byName(/^(homecontroller\.cs|index\.cshtml)$/i);
          const targetIdx = preferredFileIdx >= 0 ? preferredFileIdx : 0;
          const targetFile = res.files[targetIdx];
          if (targetFile) {
            setOpenFilePaths([targetFile.path]);
            selectFile(targetIdx, res.files);
          }
        } else {
          await refreshFiles(true, true);
        }
        toast.dismiss(loadingToast);
        toast.success(`Successfully switched to .NET ${target === 'mvc' ? 'MVC Web App' : 'Console App'}!`);
      } else {
        toast.dismiss(loadingToast);
        toast.error(res?.message || 'Failed to switch project type');
      }
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(err?.message || 'Error switching project type');
    } finally {
      setIsSwitchingSubtype(false);
      setPendingSubtype(null);
    }
  };
  const [isLoading, setIsLoading] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth > 1024);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = Number(localStorage.getItem('vlab.ide.sidebarWidth'));
    return Number.isFinite(saved) && saved >= 140 ? saved : 250;
  });
  const [rightPanelWidth, setRightPanelWidth] = useState(() => {
    const saved = Number(localStorage.getItem('vlab.ide.rightPanelWidth'));
    return Number.isFinite(saved) && saved >= 180 ? saved : 420;
  });
  const sidebarWidthRef = useRef(sidebarWidth);
  const rightPanelWidthRef = useRef(rightPanelWidth);
  sidebarWidthRef.current = sidebarWidth;
  rightPanelWidthRef.current = rightPanelWidth;

  const [isResizing, setIsResizing] = useState<'sidebar' | 'right' | null>(null);

  const startPanelResize = (
    e: React.PointerEvent<HTMLDivElement>,
    panel: 'sidebar' | 'right'
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;

    try {
      handleEl.setPointerCapture(pointerId);
    } catch (_) {}

    setIsResizing(panel);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    // Measure the closest workspace container row for 1:1 pixel coordinate precision
    const container =
      handleEl.closest<HTMLElement>('.ide-workspace-row') ||
      handleEl.closest<HTMLElement>('.ide-root-container') ||
      handleEl.parentElement?.parentElement ||
      document.body;

    const getRect = () => container.getBoundingClientRect();
    const initialRect = getRect();
    const containerWidth = initialRect.width || window.innerWidth;
    const containerRight = initialRect.right || window.innerWidth;
    const containerLeft = initialRect.left || 0;

    const onPointerMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const rect = getRect();
      const currentContainerW = rect.width || containerWidth;
      const currentContainerRight = rect.right || containerRight;
      const currentContainerLeft = rect.left || containerLeft;

      if (panel === 'sidebar') {
        const minW = 120;
        const maxW = Math.min(650, Math.max(200, currentContainerW - 280));
        const rawW = Math.round(ev.clientX - currentContainerLeft);

        if (rawW < 75) {
          setIsSidebarOpen(false);
        } else {
          setIsSidebarOpen(true);
          const clamped = Math.min(maxW, Math.max(minW, rawW));
          sidebarWidthRef.current = clamped;
          setSidebarWidth(clamped);
        }
      } else {
        // Right preview / build panel: direct width from mouse X to right edge of container
        const currentSidebarW = isSidebarOpen ? sidebarWidthRef.current : 0;
        const maxW = Math.max(280, currentContainerW - currentSidebarW - 220);
        const minW = 180;
        const rawW = Math.round(currentContainerRight - ev.clientX);
        const clamped = Math.min(maxW, Math.max(minW, rawW));
        rightPanelWidthRef.current = clamped;
        setRightPanelWidth(clamped);
      }
    };

    const cleanup = () => {
      setIsResizing(null);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';

      try {
        if (handleEl.hasPointerCapture(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch (_) {}

      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);

      localStorage.setItem('vlab.ide.sidebarWidth', String(sidebarWidthRef.current));
      localStorage.setItem('vlab.ide.rightPanelWidth', String(rightPanelWidthRef.current));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };
  const [openFilePaths, setOpenFilePaths] = useState<string[]>([]);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [consoleSession, setConsoleSession] = useState<ConsoleSessionState | null>(null);

  // Keep the newest output (or the compiler errors) in view.
  useEffect(() => {
    const el = outputScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [terminalOutput, consoleSession?.output, consoleSession?.error, lastRun]);
  const [isAndroidBuilding, setIsAndroidBuilding] = useState(false);
  const [androidBuildLogs, setAndroidBuildLogs] = useState<string>('No build logs yet. Click BUILD to start compiling your Android application.');
  const [androidApkUrl, setAndroidApkUrl] = useState<string | null>(null);
  const [copiedLogs, setCopiedLogs] = useState(false);

  const handleCopyLogs = () => {
    if (!androidBuildLogs) return;
    navigator.clipboard.writeText(androidBuildLogs).then(() => {
      setCopiedLogs(true);
      toast.success('Build logs copied to clipboard!');
      setTimeout(() => setCopiedLogs(false), 2000);
    }).catch(err => {
      console.error('Failed to copy logs:', err);
      toast.error('Failed to copy build logs');
    });
  };

  const [isRefreshingFiles, setIsRefreshingFiles] = useState(false);
  // A failed file-list request is shown as an error (with retry), never as an empty workspace.
  const [filesLoadError, setFilesLoadError] = useState<string | null>(null);
  const filesRetryRef = useRef<{ attempts: number; timer: ReturnType<typeof setTimeout> | null }>({ attempts: 0, timer: null });
  const notReadyChecksRef = useRef(0);

  const prevSessionIdRef = useRef<string>(sessionId);

  const resetEditorState = () => {
    setFiles([]);
    filesRef.current = [];
    setActiveFileIndex(-1);
    activeFileIndexRef.current = -1;
    setOpenFilePaths([]);
    setLoadedPaths(new Set());
    lastSavedContentRef.current.clear();
    dirtyPathsRef.current.clear();
    editVersionsRef.current.clear();
    saveQueueRef.current = null;
    filesLoadedRef.current = false;
    // New workspace generation: list responses requested before this point are discarded.
    listTrackerRef.current.reset();
    if (filesRetryRef.current.timer) clearTimeout(filesRetryRef.current.timer);
    filesRetryRef.current = { attempts: 0, timer: null };
    notReadyChecksRef.current = 0;
    initializingSinceRef.current = null;
    setHasReadyList(false);
    setServerReady(null);
    setFilesLoadError(null);
    setConsoleSession(null);
    setWebPreviewCode('');
    setRunningAction(null);
    setRunPhase(null);
    setDotnetBuildReady(false);
  };

  // Paths whose local copy must survive a list refresh: unsaved edits and saves still in flight.
  const localOnlyKeepPaths = () => {
    const keep = new Set<string>(dirtyPathsRef.current);
    const queue = saveQueueRef.current;
    if (queue) filesRef.current.forEach((f) => { if (queue.hasPending(f.path)) keep.add(f.path); });
    return keep;
  };

  // Loads the workspace tree. Responses are ordered (WorkspaceListTracker): a response requested
  // before a session change / project switch, or older than one already applied, is ignored, and
  // files created or uploaded after the request started are kept even when it does not list them.
  // opts.unshared: never join a list request that started before a local write.
  const refreshFiles = async (showLoading = false, requestedFresh = false, relist = false, opts: { unshared?: boolean } = {}) => {
    if (!sessionId) return;
    if (showLoading) setIsLoading(true);
    else setIsRefreshingFiles(true);
    const tracker = listTrackerRef.current;
    const ticket = tracker.begin();
    try {
      const response = await fetchFiles(sessionId, true, { refresh: relist, shared: !opts.unshared });
      if (!tracker.canApply(ticket)) return filesRef.current;
      if (response.success) {
        tracker.markApplied(ticket);
        setFilesLoadError(null);
        filesRetryRef.current.attempts = 0;
        const incoming: any[] = Array.isArray(response.files) ? response.files : [];
        const workspaceReady = response.ready !== false;
        const bootstrapFailed = String(response.bootstrapState || '').toUpperCase() === 'FAILED';
        setServerReady(workspaceReady);
        if (workspaceReady) {
          filesLoadedRef.current = true;
          setHasReadyList(true);
          initializingSinceRef.current = null;
        }
        const activePath =
          activeFileIndexRef.current >= 0 && filesRef.current[activeFileIndexRef.current]
            ? filesRef.current[activeFileIndexRef.current].path
            : null;

        // Local files this response cannot know about: unsaved edits, saves in flight, and files
        // created / uploaded after the request was sent.
        const keep = localOnlyKeepPaths();
        tracker.changedSince(ticket).forEach((p) => keep.add(p));

        // Discarding in-memory state is only allowed when nothing local could be lost. A delayed
        // or retried initial load must never wipe code the student typed in the meantime.
        const forceFresh =
          requestedFresh &&
          keep.size === 0 &&
          canDiscardLocalState(dirtyPathsRef.current.size, Boolean(saveQueueRef.current?.hasPending()));

        let applied: any[];
        if (forceFresh) {
          applied = incoming;
          setFiles(incoming);
          filesRef.current = incoming;
          setLoadedPaths(new Set());
          lastSavedContentRef.current.clear();
          dirtyPathsRef.current.clear();
        } else {
          // Merge against the latest in-memory files so typing and unsaved new files are preserved
          applied = mergeRefreshedFiles(filesRef.current, incoming, keep);
          filesRef.current = applied;
          setFiles(applied);
        }

        setOpenFilePaths((prev) => {
          const validPaths = new Set(applied.map((f: any) => f.path));
          return forceFresh
            ? (applied.length > 0 ? [applied[0].path] : [])
            : prev.filter((p) => p === 'chrome-preview' || validPaths.has(p));
        });

        setLoadedPaths((prev) => {
          if (forceFresh) return new Set();
          const next = new Set(prev);
          const validPaths = new Set(applied.map((f: any) => f.path));
          prev.forEach((p) => {
            if (!validPaths.has(p)) next.delete(p);
          });
          return next;
        });

        const retry = filesRetryRef.current;
        if (bootstrapFailed) {
          // The bootstrap gave up: say so (with Retry) instead of waiting forever.
          setFilesLoadError('The lab workspace could not be initialized. Restart the lab, or retry.');
        } else if (!workspaceReady) {
          // Still initializing (starter files may be listed already): keep checking until READY.
          // Bounded by time, not by a small number of checks: a slow bootstrap used to leave an
          // empty tree after 60 s until the page was reloaded.
          if (initializingSinceRef.current === null) initializingSinceRef.current = Date.now();
          if (Date.now() - initializingSinceRef.current < INITIALIZING_GIVE_UP_MS) {
            notReadyChecksRef.current += 1;
            if (retry.timer) clearTimeout(retry.timer);
            retry.timer = setTimeout(() => {
              retry.timer = null;
              refreshFilesRef.current?.(false, false);
            }, initializingPollDelay(notReadyChecksRef.current));
          } else {
            setFilesLoadError('The lab workspace is taking longer than expected to initialize.');
          }
        } else {
          notReadyChecksRef.current = 0;
        }

        const activeIdx = activePath ? applied.findIndex((f: any) => f.path === activePath) : -1;
        if (activeIdx >= 0 && !forceFresh) {
          setActiveFileIndex(activeIdx);
        } else if (applied.length > 0 && (forceFresh || activeFileIndexRef.current < 0)) {
          // Auto-select starter file or first file so the editor and run button are immediately ready
          const preferredFileIdx = applied.findIndex((f: any) =>
            /^(program\.cs|main\.(py|java|cs|c|cpp|dart|js|ts|php|r)|index\.(html|php|js|jsx|ts|tsx)|app\.(py|js|tsx?)|script\.(py|sh|r|m)|solution\.(cpp|py)|dockerfile|jenkinsfile|playbook\.ya?ml|main\.tf|workflow\.ya?ml|deployment\.ya?ml)$/i.test(f.name)
          );
          const targetIdx = preferredFileIdx >= 0 ? preferredFileIdx : 0;
          const targetFile = applied[targetIdx];
          if (targetFile) {
            setOpenFilePaths((prev) => (prev.includes(targetFile.path) ? prev : [...prev, targetFile.path]));
            selectFile(targetIdx, applied);
          }
        }

        if (isDotnet && !hasConfiguredSubtype && applied.length > 0) {
          const isMvc = isMvcWorkspace(applied);
          setCurrentSubtype(isMvc ? 'mvc' : 'console');
        }

        return applied;
      }
    } catch (caught) {
      if (!tracker.canApply(ticket)) return filesRef.current;
      const err = caught as { message?: string; retryable?: boolean; status?: number; payload?: { code?: string } };
      console.error('Refresh files error:', err);
      // Workspace still starting or briefly unreachable: retry with backoff. The retry is never
      // destructive (it used to re-run the initial "forceFresh" load and wipe typed code).
      // While a retry is scheduled the status stays "loading"; the error (with Retry) is shown
      // only when no retry is left. A failure is never shown as an empty workspace.
      const retry = filesRetryRef.current;
      const isListFailed = err?.payload?.code === 'WORKSPACE_LIST_FAILED';
      const maxAttempts = isListFailed ? 3 : 10;
      if ((err?.retryable || err?.status === 503 || err?.status === 504) && retry.attempts < maxAttempts) {
        retry.attempts += 1;
        if (retry.timer) clearTimeout(retry.timer);
        const delayMs = isListFailed ? 1000 * retry.attempts : Math.min(2000 * retry.attempts, 10000);
        retry.timer = setTimeout(() => {
          retry.timer = null;
          refreshFilesRef.current?.(false, false, relist);
        }, delayMs);
      } else {
        setFilesLoadError(err?.message || 'Could not load files.');
      }
    } finally {
      setIsLoading(false);
      setIsRefreshingFiles(false);
    }
  };

  useEffect(() => () => {
    if (filesRetryRef.current.timer) clearTimeout(filesRetryRef.current.timer);
  }, []);

  const refreshFilesRef = useRef(refreshFiles);
  useEffect(() => {
    refreshFilesRef.current = refreshFiles;
  });

  useEffect(() => {
    // @ts-ignore
    const searchParams = new URLSearchParams(location.search);
    const finalSessionId = propSession?.sessionId || searchParams.get('sessionId') || '';
    const lid = (searchParams.get('labId') || propSession?.labId || '').toLowerCase();

    if (finalSessionId) {
      if (prevSessionIdRef.current && prevSessionIdRef.current !== finalSessionId) {
        // Session changed: reset all in-memory editor and console cache, and the editor models
        // of the previous session.
        resetEditorState();
        disposeAllMonacoModels();
      }
      prevSessionIdRef.current = finalSessionId;
      setSessionId(finalSessionId);
      setLabId(lid);
    }
  }, [propSession, location.search]);

  useEffect(() => {
    if (sessionId) {
      refreshFiles(true, true);
    }
  }, [sessionId, labId]);

  // Auto-refresh file explorer every 3 minutes
  useEffect(() => {
    if (!sessionId) return;
    const interval = setInterval(() => {
      refreshFilesRef.current(false, false);
    }, 180000);
    return () => clearInterval(interval);
  }, [sessionId]);



  const pendingFetchRef = useRef<Set<string>>(new Set());

  const loadFileContent = async (targetPath: string) => {
    if (!sessionId || !targetPath || pendingFetchRef.current.has(targetPath)) return;
    pendingFetchRef.current.add(targetPath);
    setContentLoadingPath(targetPath);
    const versionAtRequest = editVersionsRef.current.get(targetPath);
    try {
      const res = await fetchFileContent(targetPath, sessionId, true);
      if (res && res.success) {
        // A late response must not replace code typed (or being saved) after the request started.
        const applicable = canApplyLoadedContent({
          versionAtRequest,
          versionNow: editVersionsRef.current.get(targetPath),
          isDirty: dirtyPathsRef.current.has(targetPath),
          hasPendingSave: Boolean(saveQueueRef.current?.hasPending(targetPath)),
        });
        if (!applicable) {
          markPathLoaded(targetPath);
          return;
        }
        setFiles((prev) =>
          prev.map((f) =>
            f.path === targetPath ? { ...f, content: res.content } : f
          )
        );
        markPathLoaded(targetPath);
        lastSavedContentRef.current.set(targetPath, res.content ?? '');
      }
    } catch (err) {
      console.error('Failed to load file content:', err);
    } finally {
      pendingFetchRef.current.delete(targetPath);
      setContentLoadingPath(null);
    }
  };

  const selectFile = async (newIdx: number, newFilesList?: any[]) => {
    // Picking a file always shows the code editor (leaves the MVC Final View).
    if (isMvcLab) mvc.setMode('code');
    if (newIdx === activeFileIndexRef.current && !isPreviewTabActive) return;

    const currentFiles = newFilesList || filesRef.current;

    // Save only if we have real loaded content and local edits — never write "" over a file still loading
    const prevIdx = activeFileIndexRef.current;
    if (prevIdx >= 0 && filesRef.current[prevIdx] && sessionId) {
      const prevFile = filesRef.current[prevIdx];
      const hasBody = typeof prevFile.content === 'string';
      const isDirty = dirtyPathsRef.current.has(prevFile.path);
      if (hasBody && isDirty) {
        persistFile(prevFile.path, prevFile.content).catch((err) => {
          console.error('Failed to save file before switching:', err);
        });
      }
    }

    setActiveFileIndex(newIdx);
    setIsPreviewTabActive(false);

    if (newIdx < 0 || !currentFiles[newIdx]) return;
    const targetFile = currentFiles[newIdx];
    const targetPath = targetFile.path;

    // Already loaded in memory with valid string content
    if (loadedPaths.has(targetPath) && typeof targetFile.content === 'string') {
      markPathLoaded(targetPath);
      return;
    }

    await loadFileContent(targetPath);
  };

  useEffect(() => {
    if (activeFileIndex < 0 || !sessionId) return;
    const file = files[activeFileIndex];
    if (!file?.path) return;
    if (loadedPaths.has(file.path) || typeof file.content === 'string') {
      markPathLoaded(file.path);
      return;
    }
    loadFileContent(file.path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFileIndex, sessionId]);

  const latestSaveRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    latestSaveRef.current = () => handleSave(false);
  });

  const activeFile = files[activeFileIndex];
  const activeFilePath = activeFile?.path;
  const activeFileContent = activeFile?.content;
  const hasSeleniumInActiveFile = Boolean(
    activeFileContent &&
    typeof activeFileContent === 'string' &&
    (activeFileContent.includes('selenium') || activeFileContent.includes('webdriver'))
  );
  const effectiveIsSelenium = isSelenium || hasSeleniumInActiveFile;
  const isContentReady = !!activeFilePath && (loadedPaths.has(activeFilePath) || typeof activeFileContent === 'string');
  const isContentLoading = !!activeFilePath && contentLoadingPath === activeFilePath && !isContentReady;

  useEffect(() => {
    if (activeFileIndex === -1 || !activeFilePath) return;
    if (!loadedPaths.has(activeFilePath) || isSaving) return;
    if (!dirtyPathsRef.current.has(activeFilePath)) return;

    const lastSaved = lastSavedContentRef.current.get(activeFilePath);
    if (lastSaved === activeFileContent) {
      dirtyPathsRef.current.delete(activeFilePath);
      return;
    }

    const timeout = setTimeout(() => handleSave(false), 1200);
    return () => clearTimeout(timeout);
  }, [activeFilePath, activeFileContent, activeFileIndex, loadedPaths, isSaving]);

  const isDotnetBuildMode = isDotnet && activeFile && isDotnetMvcPath(activeFile.path, activeFile.content);

  useEffect(() => {
    setDotnetBuildReady(false);
  }, [activeFile?.path, activeFile?.content]);

  useEffect(() => {
    setConsoleSession(null);
  }, [activeFilePath]);

  const isHtmlPreviewOutput = (text: string) =>
    /^\s*</.test(text) && (/<html[\s>]/i.test(text) || /<!doctype\s+html/i.test(text));

  const renderExecutionPreview = (
    runSuccess: boolean,
    rawOutput: string,
    rawError: string,
    mode: 'build' | 'run' | 'execute',
  ) => {
    if (runSuccess && mode === 'run' && isHtmlPreviewOutput(rawOutput)) {
      return rawOutput;
    }

    const escapeHtml = (text: string) =>
      text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    const cleanAnsi = (text: string) =>
      cleanDotnetOutput(
        (text || '')
          .replace(/\x1b\[[0-9;?]*[a-zA-Z=]/g, '')
          .replace(/\x1b[=>]/g, '')
          .replace(/\+\[[0-9;?]*[a-zA-Z=]/g, '')
      );

    const formattedOutput = escapeHtml(cleanAnsi(rawOutput));
    const formattedError = escapeHtml(cleanAnsi(rawError));
    const successTitle =
      mode === 'build' ? 'Build Succeeded' : mode === 'run' ? 'Run Succeeded' : 'Execution Succeeded';
    const failureTitle =
      mode === 'build' ? 'Build Failed' : mode === 'run' ? 'Run Failed' : 'Execution Failed';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            body {
              background-color: #1e1e1e;
              color: #f8f8f2;
              font-family: Consolas, Monaco, 'Andale Mono', 'Ubuntu Mono', monospace;
              padding: 16px;
              margin: 0;
              white-space: pre-wrap;
              word-break: break-all;
              font-size: 13px;
              line-height: 1.6;
            }
            .error { color: #ff5555; font-weight: bold; }
            pre {
              white-space: pre-wrap;
              word-wrap: break-word;
              margin: 0;
              font-family: inherit;
            }
            .header-success {
              color: #50fa7b;
              border-bottom: 1px solid #44475a;
              padding-bottom: 6px;
              margin-bottom: 12px;
              font-weight: bold;
              font-size: 11px;
              text-transform: uppercase;
              letter-spacing: 1px;
            }
            .header-error {
              color: #ff5555;
              border-bottom: 1px solid #44475a;
              padding-bottom: 6px;
              margin-bottom: 12px;
              font-weight: bold;
              font-size: 11px;
              text-transform: uppercase;
              letter-spacing: 1px;
            }
          </style>
        </head>
        <body>
          ${runSuccess
        ? `<div class="header-success">${successTitle}</div><pre>${formattedOutput || '(No output)'}</pre>`
        : `<div class="header-error">${failureTitle}</div><pre class="error">${formattedError && formattedError !== 'Program exited with an error' ? formattedError : formattedOutput || formattedError || 'Unknown error'}</pre>`
      }
        </body>
      </html>
    `;
  };

  const getRunningPreviewMessage = (mode: 'build' | 'run' | 'execute') => {
    if (isAndroid) return 'Building Android Project...';
    if (isDotnet && mode === 'build') return 'Validating ASP.NET project build (first build may take a few minutes)...';
    if (isDotnet && mode === 'run') return 'Starting ASP.NET web app and loading preview...';
    if (isDotnet) return 'Compiling and running C# program...';
    return 'Executing program...';
  };

  const showRunningPreview = (mode: 'build' | 'run' | 'execute') => {
    setWebPreviewCode(`
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body {
              background-color: #1e1e1e;
              color: rgba(255,255,255,0.6);
              font-family: monospace;
              padding: 16px;
              margin: 0;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              height: 80vh;
            }
            .spinner {
              width: 24px;
              height: 24px;
              border: 3px solid rgba(255,255,255,0.1);
              border-top: 3px solid #dc2626;
              border-radius: 50%;
              animation: spin 1s linear infinite;
              margin-bottom: 12px;
            }
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
            .text {
              font-size: 11px;
              text-transform: uppercase;
              letter-spacing: 1px;
              text-align: center;
              max-width: 320px;
            }
          </style>
        </head>
        <body>
          <div class="spinner"></div>
          <div class="text">${getRunningPreviewMessage(mode)}</div>
        </body>
      </html>
    `);
  };

  const handleSync = async () => {
    if (!sessionId) return;
    setIsLoading(true);
    const tracker = listTrackerRef.current;
    const ticket = tracker.begin();
    try {
      // Refresh button / after rename or delete: re-list the container so outside changes appear.
      const response = await fetchFiles(sessionId, true, { refresh: true, shared: false });
      if (!tracker.canApply(ticket)) return;
      if (response.success) {
        tracker.markApplied(ticket);
        if (response.ready !== false) {
          setHasReadyList(true);
          setServerReady(true);
          setFilesLoadError(null);
          filesLoadedRef.current = true;
        }
        const incoming = response.files || [];
        const keep = localOnlyKeepPaths();
        tracker.changedSince(ticket).forEach((p) => keep.add(p));
        const newFilesList = mergeRefreshedFiles(filesRef.current, incoming, keep);
        const activePathBefore =
          activeFileIndexRef.current >= 0
            ? filesRef.current[activeFileIndexRef.current]?.path
            : null;
        const newPaths = new Set(newFilesList.map((f: any) => f.path));

        let newActiveIdx = -1;
        if (activePathBefore && newPaths.has(activePathBefore)) {
          newActiveIdx = newFilesList.findIndex((f: any) => f.path === activePathBefore);
        } else {
          const remainingOpen = openFilePaths.filter((p) => newPaths.has(p));
          if (remainingOpen.length > 0) {
            const newActivePath = remainingOpen[remainingOpen.length - 1];
            newActiveIdx = newFilesList.findIndex((f: any) => f.path === newActivePath);
          }
        }

        const mergedFiles = newFilesList;

        filesRef.current = mergedFiles;
        setFiles(mergedFiles);

        setActiveFileIndex(newActiveIdx);
        setOpenFilePaths((prev) => prev.filter((p) => newPaths.has(p)));
        setLoadedPaths((prev) => {
          const next = new Set(prev);
          for (const p of next) {
            if (!newPaths.has(p)) next.delete(p);
          }
          return next;
        });
      }
    } catch (err) {
      console.error('Sync error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (showFeedback = true) => {
    const idx = activeFileIndexRef.current;
    const file = filesRef.current[idx];
    if (!file || !sessionId) return;
    const currentCode = editorRef.current ? editorRef.current.getValue() : file.content;
    if (typeof currentCode !== 'string') {
      if (showFeedback) toast.error('File is still loading — wait before saving.');
      return;
    }
    const lastSaved = lastSavedContentRef.current.get(file.path);
    if (!showFeedback && lastSaved === currentCode) return;

    if (showFeedback) {
      setIsSaving(true);
    }
    try {
      await persistFile(file.path, currentCode);
      // (Code is no longer copied into localStorage: it was never read back, and it left one
      // student's code in the browser for the next person who signs in.)

      if (showFeedback) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      }
    } catch (err: any) {
      console.error('Save error:', err);
      if (suggestsSessionGone(err)) onSessionMaybeEnded?.();
      if (showFeedback) {
        toast.error(err.message || 'Unable to access container workspace. Please refresh or restart the session.');
      }
    } finally {
      if (showFeedback) {
        setIsSaving(false);
      }
    }
  };

  const handleDownload = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = activeFile.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const runConsoleInteractive = async (
    code: string,
    stdinLines: string[],
    historyPrefix: string = ''
  ) => {
    const stdin = stdinLines.length > 0 ? `${stdinLines.join('\n')}\n` : '';
    setConsoleSession((prev) => (prev ? { ...prev, isRunning: true, error: null } : prev));
    setLastRun(null);

    const consoleRunTarget = resolveRunTarget({
      labId,
      labType,
      fileName: activeFile?.name,
      fileLanguage: activeFile?.language,
      selectedLanguage: selectedLang || undefined,
      isAndroid,
      isDotnet,
      isSelenium: effectiveIsSelenium,
    });

    try {
      const response = await runFile(
        {
          path: activeFile!.path,
          language: consoleRunTarget.language,
          content: code,
          labType: consoleRunTarget.resolvedLabType,
          dotnetSubtype: currentSubtype || (isMvcWorkspace(files) ? 'mvc' : 'console'),
          stdin,
        },
        sessionId,
      );

      const rawOutput = cleanDotnetOutput(response?.output != null ? String(response.output) : '');
      const rawError = cleanDotnetOutput(response?.error || response?.runtimeError || response?.syntaxError || '');
      const runSuccess = Boolean(response?.success || response?.status === 'COMPLETED');

      let plotHtml: string | null = response?.plotHtml || null;
      let textOnly = rawOutput;
      if (!plotHtml && rawOutput.includes('<!-- VLAB_PLOT_START -->')) {
        const plotMatch = rawOutput.match(/<!-- VLAB_PLOT_START -->([\s\S]*?)<!-- VLAB_PLOT_END -->/);
        if (plotMatch) {
          plotHtml = plotMatch[1].trim();
        }
      }
      textOnly = textOnly.replace(/<!-- VLAB_PLOT_START -->[\s\S]*?<!-- VLAB_PLOT_END -->/g, '').replace(/^[\r\n]+/, '').trimEnd();

      const output = extractConsoleOutput(textOnly);
      const cmdName = consoleRunTarget.commandText;

      const isInitialProbe = stdinLines.length === 0;

      // Identify missing/waiting stdin errors (EOFError, NoSuchElementException, etc.)
      const isMissingInputPattern = /NoSuchElementException|EOFError|End of stream|EndOfStreamException|No line found/i.test(rawError || rawOutput);

      // Distinguish true compile/syntax errors from missing standard input errors. A .NET build
      // failure (reported by the backend, or "error CS1002:"-style text) is never "waiting for
      // input": the program did not even start.
      const buildFailed = isBuildFailure(response);
      const isCompileError = buildFailed || (!isMissingInputPattern && /(?:\berror\s*:|\berror\s+[A-Z]+\d+\s*:|syntax error|SyntaxError|IndentationError|TabError|cannot find symbol|class, interface, or enum expected|package .* does not exist)/i.test(rawError || rawOutput));
      setLastRun({ outcome: runOutcomeOf(response), exitCode: response?.exitCode ?? null, diagnostics: diagnosticsOf(response), compiled: isDotnet });

      const isMissingInputError = !runSuccess && !isCompileError && (
        isMissingInputPattern ||
        (isInitialProbe && needsConsoleInput(code))
      );

      // Build failure: the compiler errors are shown once (as the error), never as program output.
      let cleanConsoleOutput = buildFailed ? '' : output;

      // If output was empty, check if prompt was emitted to stderr before EOF traceback
      if (!cleanConsoleOutput && rawError && isMissingInputError) {
        const promptCandidate = rawError
          .replace(/Traceback \(most recent call last\):[\s\S]*/, '')
          .replace(/Exception in thread "main"[\s\S]*/, '')
          .trim();
        if (promptCandidate) {
          cleanConsoleOutput = promptCandidate;
        }
      }

      if (isMissingInputError) {
        cleanConsoleOutput = cleanConsoleOutput
          .replace(/Exception in thread "main" java\.util\.NoSuchElementException[\s\S]*/, '')
          .replace(/Traceback \(most recent call last\):[\s\S]*/, '')
          .trimEnd();
      }

      // Interleave prompt and user inputs for natural terminal output
      let finalDisplayOutput = cleanConsoleOutput;
      if (historyPrefix) {
        let newContent = cleanConsoleOutput;
        if (consoleSession?.output && cleanConsoleOutput.startsWith(consoleSession.output)) {
          newContent = cleanConsoleOutput.slice(consoleSession.output.length);
        }
        finalDisplayOutput = historyPrefix + (newContent || '');
      }

      const sessionError = runSuccess
        ? null
        : isMissingInputError
          ? null
          : (rawError || rawOutput || 'Program exited with an error');

      setConsoleSession({
        active: true,
        code,
        output: finalDisplayOutput,
        stdinLines,
        isRunning: false,
        success: runSuccess,
        error: sessionError,
      });

      setTerminalOutput({
        command: cmdName,
        output: finalDisplayOutput || textOnly,
        plotHtml,
        error: sessionError,
        status: runSuccess ? 'success' : isMissingInputError ? 'idle' : 'error',
      });

      if (plotHtml) {
        setOutputTab('plot');
      }
    } catch (err: any) {
      if (suggestsSessionGone(err)) onSessionMaybeEnded?.();
      setLastRun({ outcome: 'error', exitCode: null, diagnostics: [], compiled: isDotnet });
      const cmdName = consoleRunTarget.commandText;
      setConsoleSession((prev) =>
        prev
          ? {
            ...prev,
            isRunning: false,
            success: false,
            error: err.message || 'Failed to run program',
          }
          : prev,
      );
      setTerminalOutput({
        command: cmdName,
        output: '',
        error: err.message || 'Failed to run program',
        status: 'error',
      });
    }
  };

  const handleConsoleInputSubmit = (value: string) => {
    if (!consoleSession || consoleSession.isRunning) return;
    const newLines = [...consoleSession.stdinLines, value];
    const currentPrompt = consoleSession.output || '';
    const turnText = currentPrompt
      ? `${currentPrompt}${currentPrompt.endsWith('\n') ? '' : ' '}${value}\n`
      : `> ${value}\n`;
    runConsoleInteractive(consoleSession.code, newLines, turnText);
  };

  const getExecutionMode = () => new Promise<'gui' | 'headless'>((resolve) => {
    setSeleniumResolve(() => resolve);
    setIsSeleniumDialogOpen(true);
  });

  // One click = save every unsaved file (server-confirmed) -> run. A second click while this is in
  // progress is ignored; the button is re-enabled after success or failure.
  const executeCode = async (dotnetAction?: 'build' | 'run') => {
    if (!sessionId || runInFlightRef.current || sessionEnded) return;
    runInFlightRef.current = true;
    setRunningAction(dotnetAction || 'run');
    setRunPhase('saving');
    try {
      try {
        await flushDirtyFiles();
      } catch (err: any) {
        const message = `Your changes could not be saved, so the program was not run: ${err?.message || 'save failed'}`;
        setOutputTab('output');
        setTerminalOutput({ command: '', output: '', error: message, status: 'error' });
        toast.error(message);
        return;
      }
      setRunPhase('running');
      await executeCodeAfterSave(dotnetAction);
    } finally {
      runInFlightRef.current = false;
      setRunningAction(null);
      setRunPhase(null);
    }
  };

  const executeCodeAfterSave = async (dotnetAction?: 'build' | 'run') => {
    if (!sessionId) return;

    // Resolve target file: if on preview tab or activeFile is missing, find the target code file
    let targetFile = activeFile;
    if (!targetFile || targetFile.path === 'chrome-preview') {
      const codePath = openFilePaths.find(p => p !== 'chrome-preview');
      targetFile = files.find(f => f.path === codePath) || files[0];
    }
    if (!isAndroid && !targetFile) return;

    // Capture the latest editor content directly from Monaco
    let currentCode = '';
    if (editorRef.current && (!isPreviewTabActive || activeFile?.path === targetFile?.path)) {
      try {
        currentCode = editorRef.current.getValue();
      } catch {}
    }
    if (!currentCode) {
      currentCode = targetFile?.content || (targetFile?.path ? lastSavedContentRef.current.get(targetFile.path) : '') || '';
    }
    // (Unsaved files were already saved and confirmed by executeCode before this point.)

    if (effectiveIsSelenium) {
      setRunningAction('run');
      try {
        const mode = await getExecutionMode();
        if (!mode) return;

        if (!openFilePaths.includes('chrome-preview')) {
          setOpenFilePaths(prev => [...prev, 'chrome-preview']);
        }
        setIsPreviewTabActive(true);

        // Immediately set state to STARTING so the preview panel shows the loader
        setSeleniumRunState({
          status: 'STARTING',
          browserUrl: null,
          logStreamUrl: null,
          runId: null,
          errorMsg: null
        });

        const runPayload = {
          path: targetFile.path,
          language: targetFile.language,
          content: currentCode,
          labType: 'testing',
          executionMode: mode
        };

        const response = await runFile(runPayload, sessionId);
        if (response && response.success) {
          if (response.browser?.title) {
            setBrowserTitle(response.browser.title);
          }
          // Dynamically pass the browserUrl to the TestingWorkspace component
          // Desktop URLs come from the backend (they carry the per-session VNC password);
          // never build them from the task IP in the browser.
          const desktopUrl = propSession?.tools?.desktop?.url || null;
          const browserUrl = response.viewerUrl || response.browser?.url || (mode === 'gui' ? desktopUrl : null);
          setSeleniumRunState(prev => ({
            ...prev,
            browserUrl,
            logStreamUrl: response.logs?.streamUrl || prev.logStreamUrl,
            runId: response.runId || prev.runId,
            status: browserUrl ? 'RUNNING' : prev.status
          }));
        } else {
          const errorMsg = response?.error || 'Failed to start Selenium environment';
          setSeleniumRunState(prev => ({
            ...prev,
            status: 'ERROR',
            errorMsg
          }));
          toast.error(errorMsg);
        }
        await refreshFiles(false);
        return response;
      } catch (err: any) {
        setSeleniumRunState(prev => ({
          ...prev,
          status: 'ERROR',
          errorMsg: err.message || 'Error executing test script'
        }));
        toast.error(err.message || 'Error executing test script');
      } finally {
        setRunningAction(null);
      }
    }

    const previewMode: 'build' | 'run' | 'execute' =
      isDotnet && dotnetAction === 'build' ? 'build' : isDotnet && dotnetAction === 'run' ? 'run' : 'execute';

    setRunningAction(dotnetAction || 'run');

    if (!isAndroid && activeFile && activeFile.language === 'html') {
      setConsoleSession(null);
      setWebPreviewCode(activeFile.content || '');
      setRunningAction(null);
      return;
    }

    const code = editorRef.current ? editorRef.current.getValue() : (activeFile?.content || '');

    const isConsoleInteractive =
      !isDotnetBuildMode &&
      !dotnetAction &&
      currentSubtype !== 'mvc' &&
      !isMvcWorkspace(files) &&
      supportsInteractiveConsoleStdin(activeFile?.language, activeFile?.name) &&
      needsConsoleInput(code);

    if (isConsoleInteractive) {
      setOutputTab('output');
      setIsOutputCollapsed(false);
      setConsoleInputValue('');
      setConsoleSession({
        active: true,
        code,
        output: '',
        stdinLines: [],
        isRunning: true,
        success: false,
        error: null,
      });
      try {
        await runConsoleInteractive(code, []);
      } finally {
        setRunningAction(null);
      }
      return;
    }

    setConsoleSession(null);

    const runTarget = resolveRunTarget({
      labId,
      labType,
      fileName: targetFile?.name,
      fileLanguage: targetFile?.language,
      selectedLanguage: selectedLang || undefined,
      isAndroid,
      isDotnet,
      isSelenium: effectiveIsSelenium,
      dotnetAction,
    });
    const commandText = runTarget.commandText;

    setTerminalOutput({
      command: commandText,
      output: '',
      error: null,
      status: 'running',
    });
    setLastRun(null);
    setOutputTab('output');

    try {
      showRunningPreview(previewMode);

      const editorCode = currentCode || (editorRef.current ? editorRef.current.getValue() : (targetFile?.content || ''));

      const effectiveDotnetSubtype = currentSubtype || (isMvcWorkspace(files) ? 'mvc' : 'console');

      const runPayload = isAndroid
        ? { path: '/workspace/build.sh', language: 'shell', content: '', labType: runTarget.resolvedLabType }
        : isDotnet
          ? {
            path: targetFile?.path,
            language: 'csharp',
            content: editorCode,
            labType: 'dotnet',
            dotnetSubtype: effectiveDotnetSubtype,
            ...(dotnetAction ? { action: dotnetAction } : {}),
          }
          : {
            path: targetFile?.path,
            language: runTarget.language,
            content: editorCode,
            labType: runTarget.resolvedLabType,
          };

      const response = await runFile(runPayload, sessionId);

      if (response) {
        const runSuccess = Boolean(response.success || response.status === 'COMPLETED');
        const rawOutput = cleanDotnetOutput(response.output != null ? String(response.output) : '');
        const rawError = cleanDotnetOutput(
          [response.error, response.syntaxError, response.runtimeError, response.stderr]
            .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
            .reduce((acc, part) => {
              const trimmed = part.trim();
              return acc.includes(trimmed) ? acc : acc ? `${acc}\n${trimmed}` : trimmed;
            }, '')
        );

        // Extract plot HTML if present in response or output
        let plotHtml: string | null = response.plotHtml || null;
        let textOnly = rawOutput;
        if (!plotHtml && rawOutput.includes('<!-- VLAB_PLOT_START -->')) {
          const plotMatch = rawOutput.match(/<!-- VLAB_PLOT_START -->([\s\S]*?)<!-- VLAB_PLOT_END -->/);
          if (plotMatch) {
            plotHtml = plotMatch[1].trim();
          }
        }
        textOnly = cleanDotnetOutput(
          textOnly.replace(/<!-- VLAB_PLOT_START -->[\s\S]*?<!-- VLAB_PLOT_END -->/g, '').replace(/^[\r\n]+/, '').trimEnd()
        );

        const cleanOutput = extractConsoleOutput(textOnly);
        const finalOutput = cleanDotnetOutput(cleanOutput !== undefined && cleanOutput !== '' ? cleanOutput : textOnly);
        // .NET: a compile error means the program never ran. The output panel shows the parsed
        // compiler diagnostics (clickable), not the raw MSBuild text twice.
        const buildFailed = isBuildFailure(response);
        const diagnostics = diagnosticsOf(response);
        setLastRun({ outcome: runOutcomeOf(response), exitCode: response.exitCode ?? null, diagnostics, compiled: isDotnet });
        if (buildFailed) {
          const errorDiags = diagnostics.filter((d) => d.severity === 'error');
          setTerminalOutput({
            command: commandText,
            output: '',
            plotHtml: null,
            // Without parsed diagnostics (older backend) the cleaned compiler text is shown.
            error: errorDiags.length ? null : (rawError || finalOutput || 'Build failed. The program was not run.'),
            status: 'error',
          });
          setWebPreviewCode(renderExecutionPreview(false, '', errorDiags.map(formatRunDiagnostic).join('\n') || rawError, 'build'));
          return;
        }
        const isMissingInput = !runSuccess && /NoSuchElementException|EOFError|End of stream|EndOfStreamException|No line found/i.test(rawError || rawOutput);
        if (isMissingInput) {
          const promptCandidate = (cleanOutput || rawOutput || rawError)
            .replace(/Traceback \(most recent call last\):[\s\S]*/, '')
            .replace(/Exception in thread "main"[\s\S]*/, '')
            .trimEnd();

          setOutputTab('output');
          setIsOutputCollapsed(false);
          setConsoleInputValue('');
          setConsoleSession({
            active: true,
            code: editorCode,
            output: promptCandidate,
            stdinLines: [],
            isRunning: false,
            success: false,
            error: null,
          });
          return;
        }

        setTerminalOutput({
          command: commandText,
          output: finalOutput,
          plotHtml: plotHtml,
          error: runSuccess ? null : (rawError || 'Execution failed'),
          status: runSuccess ? 'success' : 'error',
        });

        // Automatically switch to the Graph / Plot tab when an interactive plot is generated
        if (plotHtml) {
          setOutputTab('plot');
        }

        if (runSuccess && previewMode === 'build' && isDotnetBuildMode) {
          setDotnetBuildReady(true);
        }
        if (/build succeeded/i.test(rawOutput)) {
          setDotnetBuildReady(true);
        }

        setWebPreviewCode(renderExecutionPreview(runSuccess, textOnly, rawError, previewMode));
      } else {
        setTerminalOutput({
          command: commandText,
          output: '',
          error: 'No output received from the runtime engine.',
          status: 'error',
        });
        setWebPreviewCode(`
          <html>
            <body style="background-color: #1e1e1e; color: #ff5555; font-family: monospace; padding: 16px;">
              <h3 style="color: #ff5555;">Execution Error</h3>
              <p>No output received from the runtime engine.</p>
            </body>
          </html>
        `);
      }

      // Background re-list (non-blocking) so files the program created appear; output shows immediately
      refreshFiles(false, false, true).catch((err) => console.warn('Background file refresh error:', err));
    } catch (err: any) {
      if (suggestsSessionGone(err)) onSessionMaybeEnded?.();
      setLastRun({ outcome: 'error', exitCode: null, diagnostics: [], compiled: isDotnet });
      setTerminalOutput({
        command: commandText,
        output: '',
        error: err.message || 'Failed to call the code execution service.',
        status: 'error',
      });
      setWebPreviewCode(`
        <html>
          <body style="background-color: #1e1e1e; color: #ff5555; font-family: monospace; padding: 16px;">
            <h3 style="color: #ff5555;">Execution Error</h3>
            <p>${err.message || 'Failed to call the code execution service.'}</p>
          </body>
        </html>
      `);
    } finally {
      setRunningAction(null);
    }
  };

  const handleRun = async () => {
    if (runInFlightRef.current) return;
    let currentActive = activeFile;
    if (!currentActive) {
      if (files.length > 0) {
        await selectFile(0);
        currentActive = files[0];
      } else if (!filesLoadedRef.current) {
        // The file list has not arrived yet: do not ask the student to create files that exist.
        toast.info('Workspace files are still loading. Run will be available in a moment.');
        return;
      } else {
        toast.info('No files in workspace. Creating a new file...');
        await handleAddFile();
        return;
      }
    }

    if (effectiveIsSelenium) {
      let initialUrl = 'http://localhost:5173/login';
      if (currentActive && currentActive.content) {
        // Try direct get/navigate matches first
        const directMatch = currentActive.content.match(/driver\.(?:get|navigate\(\)\.to)\s*\(\s*['"](https?:\/\/[^'"]+)['"]\s*\)/i);
        if (directMatch) {
          initialUrl = directMatch[1];
        } else {
          // Fallback: extract the first URL literal starting with http anywhere in the code
          const fallbackMatch = currentActive.content.match(/https?:\/\/[a-zA-Z0-9][-a-zA-Z0-9._]*\.[a-zA-Z]{2,}(?:\/[^'"\s]*)?/);
          if (fallbackMatch) {
            initialUrl = fallbackMatch[0];
          }
        }
      }
      setExtractedUrl(initialUrl);
      executeCode();
    } else {
      executeCode();
    }
  };

  const handleToggleBrowserPreview = () => {
    if (isPreviewTabActive) {
      setIsPreviewTabActive(false);
    } else {
      if (!openFilePaths.includes('chrome-preview')) {
        setOpenFilePaths(prev => [...prev, 'chrome-preview']);
      }
      setIsPreviewTabActive(true);
      if (!seleniumRunState.browserUrl) {
        const desktopUrl = propSession?.tools?.desktop?.url || null;
        if (desktopUrl) {
          setSeleniumRunState(prev => ({
            ...prev,
            browserUrl: desktopUrl,
            status: prev.status === 'IDLE' ? 'RUNNING' : prev.status
          }));
        } else {
          toast.info('The browser desktop is not ready yet. Try again in a few seconds.');
        }
      }
    }
  };

  const handleOpenPreviewNewTab = () => {
    if (!webPreviewCode) {
      toast.info('No output available yet. Click RUN first.');
      return;
    }
    const blob = new Blob([webPreviewCode], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  };

  const handleAndroidBuild = async () => {
    if (!sessionId) return;
    if (isAndroidBuilding) {
      toast.info('A build is already running.');
      return;
    }
    setIsAndroidBuilding(true);
    setAndroidBuildLogs(
      'Starting Android build...\n' +
      'First build in a new session downloads Gradle + dependencies (often 3–8 min).\n' +
      'Later builds reuse the cache and are much faster.\n' +
      'Live logs stream below...\n'
    );
    setAndroidApkUrl(null);

    try {
      const response = await startAndroidBuild(sessionId);
      if (response && response.success) {
        toast.info('Android build started. First build can take several minutes.');

        let offset = 0;
        let isDone = false;
        const startedAt = Date.now();
        const MAX_BUILD_MS = 20 * 60 * 1000; // 20 minutes hard stop

        const pollInterval = setInterval(async () => {
          if (isDone) {
            clearInterval(pollInterval);
            return;
          }

          if (Date.now() - startedAt > MAX_BUILD_MS) {
            isDone = true;
            clearInterval(pollInterval);
            setIsAndroidBuilding(false);
            setAndroidBuildLogs(prev => prev + '\n\nBuild timed out after 20 minutes. Click BUILD to retry.');
            toast.error('Android build timed out.');
            return;
          }

          try {
            const statusRes = await fetchAndroidBuildStatus(sessionId, offset);
            if (statusRes) {
              if (statusRes.logs) {
                setAndroidBuildLogs(prev => prev + statusRes.logs);
              }
              offset = statusRes.offset;

              if (statusRes.status === 'SUCCESS') {
                isDone = true;
                clearInterval(pollInterval);
                setIsAndroidBuilding(false);
                toast.success('Android build completed successfully!');
                const token = useAuthStore.getState().auth.accessToken;
                const downloadUrl = `${resolveApiRelativeUrl('/api/android/download')}?sessionId=${sessionId}&token=${encodeURIComponent(token || '')}`;
                setAndroidApkUrl(downloadUrl);
              } else if (statusRes.status === 'FAILED') {
                isDone = true;
                clearInterval(pollInterval);
                setIsAndroidBuilding(false);
                toast.error('Android build failed. Check logs.');
              }
            }
          } catch (pollErr: any) {
            console.error('Error polling android build status:', pollErr);
          }
        }, window.location.hostname === 'localhost' ? 5000 : 2000);
      } else {
        setAndroidBuildLogs(prev => prev + '\nError: No response received or build failed to trigger.');
        toast.error('Android build failed to start.');
        setIsAndroidBuilding(false);
      }
    } catch (err: any) {
      const errMsg = err.message || 'Failed to start build.';
      const isConflict = /already running|409/i.test(errMsg);
      setAndroidBuildLogs(prev => prev + `\nError: ${errMsg}`);
      toast.error(isConflict ? 'A build is already running. Wait for it to finish.' : `Android build failed: ${errMsg}`);
      setIsAndroidBuilding(false);
    }
  };

  const handleDownloadApk = () => {
    if (!androidApkUrl) return;
    const link = document.createElement('a');
    link.href = androidApkUrl;
    link.setAttribute('download', 'app-debug.apk');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const resolveCreateFolderPath = (explicitPath?: string) => {
    const folderPaths = new Set<string>();
    files.forEach((f) => {
      const parts = String(f.path || '').split('/').filter(Boolean);
      // /workspace/a/b/c.java → folders: /workspace, /workspace/a, /workspace/a/b
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc += `/${parts[i]}`;
        folderPaths.add(acc);
      }
    });
    folderPaths.add('/workspace');

    const candidates = [
      explicitPath,
      selectedFolderPath,
      activeFile?.path ? activeFile.path.substring(0, activeFile.path.lastIndexOf('/')) : '',
      '/workspace',
    ].filter(Boolean) as string[];

    for (const candidate of candidates) {
      if (folderPaths.has(candidate)) return candidate;
    }
    return '/workspace';
  };

  // Workspace lifecycle shown in the file panel; New File / Upload need 'ready' or 'empty'.
  const workspaceStatus = deriveWorkspaceStatus({
    hasReadyList,
    serverReady,
    error: filesLoadError,
    switching: isSwitchingSubtype,
    fileCount: files.length,
  });
  const workspaceWritable = canModifyWorkspace(workspaceStatus) && !sessionEnded;
  const fileActionsDisabled = !workspaceWritable || fileActionBusy !== null;

  const retryWorkspaceLoad = () => {
    // Non-destructive: merges with what is shown, never re-creates or overwrites files.
    if (filesRetryRef.current.timer) clearTimeout(filesRetryRef.current.timer);
    filesRetryRef.current = { attempts: 0, timer: null };
    initializingSinceRef.current = null;
    notReadyChecksRef.current = 0;
    setFilesLoadError(null);
    refreshFiles(true, false, false, { unshared: true });
  };

  const handleAddFile = async (targetFolderPath?: string) => {
    if (!workspaceWritable) {
      toast.info(
        sessionEnded
          ? 'The lab session has ended.'
          : workspaceStatus === 'error'
            ? 'Could not load workspace files yet. Click Retry in the Files panel.'
            : 'Workspace files are still loading. You can create files once they are ready.'
      );
      return;
    }
    if (creatingFileRef.current) return;
    if (openFilePaths.length >= 8) {
      toast.error('Maximum of 8 files can be open in the tabs at the same time. Please close some tabs first.');
      return;
    }

    const currentLab = labs.find(l => l.id === labId || l.name?.toLowerCase() === labId || l.title?.toLowerCase() === labId);
    const labName = currentLab?.name || currentLab?.title || '';
    const rules = getLabExtensionRules(labName, labId, labType);
    const selectedLangOption = multiLangOptions?.find((o) => o.value === selectedLang);
    const defaultName = selectedLangOption?.defaultFileName || rules.defaultFileName;

    const createIn = resolveCreateFolderPath(targetFolderPath);
    setSelectedFolderPath(createIn);

    const folderLabel = createIn.replace(/^\/workspace\/?/, '') || 'workspace root';
    const fileName = window.prompt(`Create file in:\n${folderLabel}\n\nEnter file name:`, defaultName);
    if (!fileName) return;

    if (!isValidLabFileName(fileName, rules.extensions)) {
      toast.error(
        `Workspace Restriction: Invalid file extension. Only the following extensions are allowed for ${rules.courseName}: ${rules.extensions.map(e => `.${e}`).join(', ')}`
      );
      return;
    }

    const currentFiles = filesRef.current;
    const newFile = {
      name: fileName,
      path: `${createIn}/${fileName}`,
      type: 'file',
      language: detectLanguage(fileName),
      // Only pre-fill starter code for the first file in an empty workspace; additional files start blank.
      content: currentFiles.length === 0 ? getDefaultStarterContent(fileName, { isDotnet }) : '',
    };
    if (sessionId) {
      const existingIdx = currentFiles.findIndex(f => f.path === newFile.path);
      if (existingIdx !== -1) {
        // Never replace an existing file (and its saved code) with an empty one: open it instead.
        toast.info(`${fileName} already exists in ${folderLabel}. Opened it instead.`);
        setOpenFilePaths(prev => (prev.includes(newFile.path) ? prev : [...prev, newFile.path]));
        selectFile(existingIdx, currentFiles).catch(() => { });
        return;
      }
      // One creation at a time: repeated clicks / Enter cannot create or save the file twice.
      creatingFileRef.current = true;
      setFileActionBusy('create');
      const targetIdx = currentFiles.length;
      const updatedList = [...currentFiles, newFile];
      listTrackerRef.current.noteLocalChange(newFile.path);

      filesRef.current = updatedList;
      setFiles(updatedList);
      setOpenFilePaths(prev => {
        if (!prev.includes(newFile.path)) return [...prev, newFile.path];
        return prev;
      });
      setLoadedPaths(prev => {
        const next = new Set(prev);
        next.add(newFile.path);
        return next;
      });
      dirtyPathsRef.current.delete(newFile.path);
      setActiveFileIndex(targetIdx);
      selectFile(targetIdx, updatedList).catch(() => { });
      try {
        // Through the ordered queue: typing right after creation cannot be overwritten by the
        // (slower) creation request finishing last.
        await persistFile(newFile.path, newFile.content);
        toast.success(`Created ${fileName} in ${folderLabel}`);
        // A fresh listing (never one that started before the save) so the tree is up to date.
        await refreshFiles(false, false, false, { unshared: true });
      } catch (err: any) {
        console.error('Failed to save newly added file on backend:', err);
        // Kept in the tree as unsaved: the next save retries it and refreshes cannot drop it.
        dirtyPathsRef.current.add(newFile.path);
        toast.error(`Failed to create ${fileName}: ${err?.message || 'save failed'}. It is kept as unsaved; press Save to retry.`);
      } finally {
        creatingFileRef.current = false;
        setFileActionBusy(null);
      }
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;
    if (!workspaceWritable) {
      toast.info('Workspace files are still loading. You can upload once they are ready.');
      return;
    }
    if (fileActionBusy) return;

    const uploadName = isDotnet ? normalizeDotnetUploadName(file.name) : file.name;
    const filePath = `/workspace/${uploadName}`;
    const exists = filesRef.current.some(f => f.path === filePath);

    if (!exists && filesRef.current.length >= 5) {
      toast.error('Workspace Limit Reached: You can have a maximum of 5 files in the workspace.');
      return;
    }

    if (!openFilePaths.includes(filePath) && openFilePaths.length >= 8) {
      toast.error('Maximum of 8 files can be open in the tabs at the same time. Please close some tabs first.');
      return;
    }

    const currentLab = labs.find(l => l.id === labId || l.name?.toLowerCase() === labId || l.title?.toLowerCase() === labId);
    const labName = currentLab?.name || currentLab?.title || '';
    const rules = getLabExtensionRules(labName, labId, labType);

    if (!isValidLabFileName(uploadName, rules.extensions)) {
      toast.error(
        `Workspace Restriction: Invalid file extension. Only the following extensions are allowed for ${rules.courseName}: ${rules.extensions.map(e => `.${e}`).join(', ')}`
      );
      return;
    }

    if (isDotnet && uploadName !== file.name) {
      toast.info(`Renamed upload to ${uploadName} for .NET MVC compatibility`);
    }

    if (exists && !window.confirm(`${uploadName} already exists. Replace its content with the uploaded file?`)) {
      return;
    }

    // One upload at a time (repeated selections cannot send the same file twice).
    setFileActionBusy('upload');
    const reader = new FileReader();
    reader.onerror = () => {
      setFileActionBusy(null);
      toast.error(`Could not read ${file.name}.`);
    };
    reader.onload = async (e) => {
      const fileContent = e.target?.result as string;
      const newFile = { name: uploadName, path: filePath, type: 'file', language: detectLanguage(uploadName), content: fileContent };
      if (!sessionId) {
        setFileActionBusy(null);
        return;
      }
      // Optimistically add to files, open tab, and select it. Recorded as a local change so a
      // list response requested before this upload cannot remove it from the tree.
      listTrackerRef.current.noteLocalChange(newFile.path);
      const newFilesList = [...filesRef.current];
      const existingIdx = newFilesList.findIndex(f => f.path === newFile.path);
      if (existingIdx !== -1) newFilesList[existingIdx] = newFile;
      else newFilesList.push(newFile);
      filesRef.current = newFilesList;
      setFiles(newFilesList);
      setOpenFilePaths(prev => (prev.includes(newFile.path) ? prev : [...prev, newFile.path]));
      setLoadedPaths(prev => new Set(prev).add(newFile.path));
      editVersionsRef.current.bump(newFile.path);
      const targetIdx = newFilesList.findIndex(f => f.path === newFile.path);
      if (targetIdx !== -1) selectFile(targetIdx, newFilesList).catch(() => { });

      try {
        await persistFile(newFile.path, newFile.content);
        toast.success(`Uploaded ${uploadName}`);
        await refreshFiles(false, false, false, { unshared: true });
      } catch (err: any) {
        console.error('Failed to save uploaded file on backend:', err);
        // Kept as unsaved (not silently lost): Save retries it, refreshes keep it.
        dirtyPathsRef.current.add(newFile.path);
        toast.error(`Upload of ${uploadName} failed: ${err?.message || 'save failed'}. It is kept as unsaved; press Save to retry.`);
      } finally {
        setFileActionBusy(null);
      }
    };
    reader.readAsText(file);
  };

  const handleCloseFile = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    if (path === 'chrome-preview') {
      setOpenFilePaths(prev => {
        const next = prev.filter(p => p !== 'chrome-preview');
        setIsPreviewTabActive(false);
        if (next.length > 0) {
          const newActivePath = next[next.length - 1];
          const newActiveIdx = files.findIndex(f => f.path === newActivePath);
          setActiveFileIndex(newActiveIdx);
        } else {
          setActiveFileIndex(-1);
        }
        return next;
      });
      return;
    }

    setOpenFilePaths(prev => {
      const next = prev.filter(p => p !== path);
      const closedFileIdx = files.findIndex(f => f.path === path);
      if (activeFileIndex === closedFileIdx) {
        if (next.length > 0) {
          const newActivePath = next[next.length - 1];
          if (newActivePath === 'chrome-preview') {
            setIsPreviewTabActive(true);
          } else {
            const newActiveIdx = files.findIndex(f => f.path === newActivePath);
            setActiveFileIndex(newActiveIdx);
            setIsPreviewTabActive(false);
          }
        } else {
          setActiveFileIndex(-1);
          setIsPreviewTabActive(false);
        }
      }
      return next;
    });
  };

  const handleEditorChange = (value: string | undefined) => {
    if (value === undefined) return;
    const idx = activeFileIndexRef.current;
    const path = filesRef.current[idx]?.path;
    if (idx < 0 || !path) return;

    markPathLoaded(path);
    dirtyPathsRef.current.add(path);
    editVersionsRef.current.bump(path);
    if (isMvcLab) mvc.markSourcesChanged(); // the last build no longer matches the sources

    // Immediately update ref so Run, Save, and tab switching always have the latest content with 0 latency
    if (filesRef.current[idx]) {
      filesRef.current[idx].content = value;
    }

    // Debounce the heavy React component tree re-render so Monaco typing stays 60fps smooth
    if (typingDebounceTimerRef.current) {
      clearTimeout(typingDebounceTimerRef.current);
    }
    typingDebounceTimerRef.current = setTimeout(() => {
      setFiles((prev) => {
        const currentIdx = prev[idx]?.path === path ? idx : prev.findIndex((f) => f.path === path);
        if (currentIdx < 0) return prev;
        if (prev[currentIdx].content === value) return prev;
        const updated = [...prev];
        updated[currentIdx] = { ...updated[currentIdx], content: value };
        return updated;
      });
    }, 200);
  };

  if (isLoading && !sessionId) {
    return (
      <div className="h-full w-full bg-[#f4f6f8] flex flex-col items-center justify-center gap-4">
        <div className="w-10 h-10 border-4 border-slate-200 border-t-red-600 rounded-full animate-spin" />
        <p className="text-slate-500 text-xs uppercase tracking-widest font-bold">Connecting to Lab Environment...</p>
      </div>
    );
  }

  const currentLab = labs.find(l => l.id === labId || l.name?.toLowerCase() === labId || l.title?.toLowerCase() === labId);
  const currentLabName = currentLab?.name || currentLab?.title || propSession?.labName || '';
  const labRules = getLabExtensionRules(currentLabName, labId, labType);
  const isPythonLab = canonicalLab === 'python';
  const labTitle = isPythonLab
    ? 'Python Lab'
    : isDotnet
      ? `.NET ${currentSubtype === 'mvc' ? 'MVC' : 'Console'} Lab`
      : (currentLabName || labRules.courseName || 'Virtual Lab');
  const labSubtitle = isPythonLab
    ? 'Write, Run and Explore Python Programs'
    : isDotnet
      ? (currentSubtype === 'mvc' ? 'Model-View-Controller Web Application' : 'Command-Line Console Application')
      : `Write, Run and Explore ${labTitle} Programs`;

  const needsInput = !!consoleSession && !consoleSession.isRunning && !consoleSession.success && !consoleSession.error;

  const handleTerminalConsoleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!consoleSession || consoleSession.isRunning) return;
    const val = consoleInputValue;
    setConsoleInputValue('');
    const newLines = [...consoleSession.stdinLines, val];

    const currentPrompt = consoleSession.output || '';
    const turnText = currentPrompt
      ? `${currentPrompt}${currentPrompt.endsWith('\n') ? '' : ' '}${val}\n`
      : `> ${val}\n`;

    runConsoleInteractive(consoleSession.code, newLines, turnText);
  };

  return (
    <div className="h-full w-full bg-[#f4f6f8] flex flex-col p-3 sm:p-4 gap-3.5 select-none font-sans overflow-hidden relative">
      {/* Soft ambient corner accents matching the reference design */}
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-red-200/25 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-rose-100/30 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/90 px-4 py-3 flex items-center justify-between shrink-0 gap-3 z-10">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-semibold text-xs sm:text-sm rounded-xl shadow-sm shadow-red-500/20 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Back to Dashboard"
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-3 min-w-0">
            {isPythonLab ? (
              <PythonIcon className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center text-red-600 shrink-0">
                <Code2 size={20} />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight truncate">
                {labTitle}
              </h1>
              <span className="text-[11px] text-slate-500 font-normal truncate">
                {labSubtitle}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {remainingTime && (
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-mono font-bold shadow-xs">
              <Clock size={14} className="text-red-500 shrink-0" />
              <span>{remainingTime}</span>
            </div>
          )}

          {activeLabWallet && (
            <div className="hidden lg:flex items-center gap-1.5 text-emerald-700 font-mono text-xs font-bold bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl shadow-xs">
              <Coins size={14} className="text-emerald-600 shrink-0" />
              <span>{displayTokens} TOKENS</span>
            </div>
          )}

          {isAndroid && (
            <div className="flex items-center gap-2">
              <button
                onClick={handleAndroidBuild}
                disabled={isAndroidBuilding}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-white font-semibold text-xs transition-all shadow-sm active:scale-95 disabled:opacity-50"
              >
                <Play size={13} className="fill-white" />
                <span>{isAndroidBuilding ? 'Building...' : 'Build'}</span>
              </button>
              {androidApkUrl && (
                <button
                  onClick={handleDownloadApk}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors shadow-sm"
                >
                  <Download size={13} />
                  <span>APK</span>
                </button>
              )}
            </div>
          )}

          {/* .NET Subtype Live Switcher */}
          {isDotnet && (
            <div className="flex items-center bg-slate-100/90 p-0.5 sm:p-1 rounded-xl border border-slate-200/80 shadow-xs">
              <button
                type="button"
                onClick={() => handleRequestSubtypeSwitch('console')}
                disabled={isSwitchingSubtype || isRunning || !!mvc.busy}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-bold transition-all ${
                  currentSubtype === 'console'
                    ? 'bg-white text-red-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                } ${isSwitchingSubtype || isRunning || mvc.busy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                title={currentSubtype === 'console' ? 'Console App Active' : 'Switch to .NET Console App'}
              >
                {isSwitchingSubtype && pendingSubtype === 'console' ? (
                  <RotateCw size={13} className="animate-spin text-red-600" />
                ) : (
                  <TerminalIcon size={13} className={currentSubtype === 'console' ? 'text-red-600' : 'text-slate-500'} />
                )}
                <span>Console</span>
              </button>
              <button
                type="button"
                onClick={() => handleRequestSubtypeSwitch('mvc')}
                disabled={isSwitchingSubtype || isRunning || !!mvc.busy}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-bold transition-all ${
                  currentSubtype === 'mvc'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                } ${isSwitchingSubtype || isRunning || mvc.busy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                title={currentSubtype === 'mvc' ? 'MVC Web App Active' : 'Switch to .NET MVC Web App'}
              >
                {isSwitchingSubtype && pendingSubtype === 'mvc' ? (
                  <RotateCw size={13} className="animate-spin text-indigo-600" />
                ) : (
                  <Globe size={13} className={currentSubtype === 'mvc' ? 'text-indigo-600' : 'text-slate-500'} />
                )}
                <span>MVC</span>
              </button>
            </div>
          )}

          {/* Multi-language selector for DSA / OOP labs */}
          {!isDotnet && multiLangOptions && (
            <div className="flex items-center gap-1.5 bg-slate-100/90 px-2.5 py-1 rounded-xl border border-slate-200/80 shadow-xs">
              <Code2 size={13} className="text-slate-500 shrink-0" />
              <select
                aria-label="Compiler Language"
                value={selectedLang || multiLangOptions[0].value}
                onChange={(e) => {
                  const nextLang = e.target.value;
                  setSelectedLang(nextLang);
                  const opt = multiLangOptions.find((o) => o.value === nextLang);
                  const matchIdx = files.findIndex(
                    (f: any) => f.type !== 'folder' && detectLanguage(f.name || '') === nextLang,
                  );
                  if (matchIdx >= 0) {
                    const targetFile = files[matchIdx];
                    setOpenFilePaths((prev) => (prev.includes(targetFile.path) ? prev : [...prev, targetFile.path]));
                    selectFile(matchIdx, files);
                  } else if (opt) {
                    toast.info(`Selected ${opt.label}. Use + New File to create ${opt.defaultFileName}.`);
                  }
                }}
                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer pr-1"
              >
                {multiLangOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Web Preview Toggle for Testing / Selenium */}
          {effectiveIsSelenium && (
            <button
              type="button"
              onClick={handleToggleBrowserPreview}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer border ${
                isPreviewTabActive
                  ? 'bg-sky-50 text-sky-600 border-sky-300 shadow-sky-500/10'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200/90'
              }`}
              title={isPreviewTabActive ? 'Currently Viewing Web Preview' : 'Open Browser Web Preview'}
            >
              <Globe size={14} className={isPreviewTabActive ? 'text-sky-600' : 'text-slate-500'} />
              <span>Web Preview</span>
            </button>
          )}

          {isMvcLab ? (
            <>
              {/* ASP.NET Core MVC: Run = save all, build (only if the code changed), start the app
                  and show it in Final View. A build error stops there and opens the Errors tab. */}
              <button
                type="button"
                onClick={async () => {
                  setIsOutputCollapsed(false); // build output and startup logs appear in the Output panel
                  const started = await mvc.run(false);
                  // Files the build step cleaned up (e.g. an old duplicate Program.cs) disappear
                  // from the tree without a manual refresh.
                  refreshFiles(false, false, true).catch(() => {});
                  if (!started && suggestsSessionGone(mvc.getLastError())) onSessionMaybeEnded?.();
                }}
                disabled={!!mvc.busy || !sessionId || sessionEnded}
                className="flex items-center gap-2 px-4 sm:px-5 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs sm:text-sm rounded-xl shadow-sm shadow-red-500/20 active:scale-95 transition-all cursor-pointer"
                title={mvc.view.app.status === 'running' ? 'Save all files, rebuild and restart the application if your code changed' : 'Save all files, build the project and start the web application'}
              >
                {mvc.busy === 'run' ? <RotateCw size={14} className="animate-spin text-white" /> : <Play size={14} className="fill-white text-white" />}
                <span>{mvc.busy === 'run' ? actionProgressLabel('run', mvc.phase) : 'Run'}</span>
              </button>
              <button
                type="button"
                onClick={() => mvc.openFinalView()}
                disabled={!sessionId || sessionEnded}
                className={`flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm border shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-50 ${
                  mvc.mode === 'final'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : mvc.view.previewAvailable
                      ? 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-300'
                      : 'bg-white hover:bg-slate-50 text-slate-500 border-slate-200'
                }`}
                title={mvc.view.previewAvailable ? 'Show your running website inside the lab' : 'Please run your MVC application before opening the final view.'}
              >
                <Globe size={14} />
                <span>Final View</span>
              </button>
            </>
          ) : (
            <button
              onClick={handleRun}
              disabled={isRunning || sessionEnded}
              className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 disabled:opacity-50 text-white font-semibold text-xs sm:text-sm rounded-xl shadow-sm shadow-red-500/20 active:scale-95 transition-all cursor-pointer"
              title="Run Code (Ctrl+Enter)"
            >
              {isRunning ? (
                <RotateCw size={14} className="animate-spin text-white" />
              ) : (
                <Play size={14} className="fill-white text-white" />
              )}
              <span>{isRunning ? (runPhase === 'saving' ? 'Saving...' : isAndroid ? 'Building...' : 'Running...') : 'Run'}</span>
            </button>
          )}

          <button
            onClick={() => {
              resetEditorState();
              onStopLab?.();
            }}
            className="flex items-center gap-2 px-5 py-2 bg-[#fff1f2] hover:bg-[#ffe4e6] text-rose-600 border border-rose-200 font-semibold text-xs sm:text-sm rounded-xl shadow-xs active:scale-95 transition-all cursor-pointer"
            title="Stop Lab Session"
          >
            <div className="w-3 h-3 bg-rose-600 rounded-xs" />
            <span>Stop</span>
          </button>
        </div>
      </div>

      {/* Main Workspace: Files on Left, Editor + Output on Right */}
      <div className="flex-1 flex gap-3.5 min-h-0 min-w-0 z-10">
        {/* Left Files Sidebar */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/90 p-3.5 sm:p-4 flex flex-col justify-between shrink-0 w-52 sm:w-56 md:w-60 lg:w-64 h-full overflow-hidden">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
            <span className="text-sm font-bold text-slate-800 tracking-tight">Files</span>
            <div className="flex items-center gap-1">
              <button
                onClick={handleSync}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                title="Sync Workspace"
              >
                <RotateCw size={15} className={isLoading || isRefreshingFiles ? 'animate-spin text-red-500' : ''} />
              </button>
              <button
                onClick={() => handleAddFile()}
                disabled={fileActionsDisabled}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                title={workspaceWritable ? 'New file' : 'Available once the workspace files have loaded'}
              >
                <MoreVertical size={15} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-2 pr-1 space-y-0.5" aria-busy={workspaceStatus === 'loading' || workspaceStatus === 'initializing'}>
            {files.length > 0 && workspaceStatus === 'initializing' && (
              <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2 py-1.5 text-[11px] text-amber-800" role="status">
                <Loader2 size={12} className="animate-spin shrink-0" />
                <span>Workspace is still initializing. New File and Upload unlock when it is ready.</span>
              </div>
            )}
            {buildFileTree(files).map((node) => renderTreeNode(node, 0))}
            {files.length === 0 && (workspaceStatus === 'loading' || workspaceStatus === 'initializing') && (
              <div className="py-8 flex flex-col items-center gap-2 text-center text-xs text-slate-500" role="status" aria-live="polite">
                <Loader2 size={18} className="animate-spin text-red-500" />
                <span>Loading workspace files...</span>
                {workspaceStatus === 'initializing' && (
                  <span className="text-[11px] text-slate-400">Preparing your lab workspace. This can take a minute.</span>
                )}
              </div>
            )}
            {workspaceStatus === 'error' && (
              <div className="py-6 px-3 text-center text-xs text-slate-500 space-y-2" role="alert">
                <div>{filesLoadError || 'Could not load the workspace files.'}</div>
                <button
                  onClick={retryWorkspaceLoad}
                  disabled={isRefreshingFiles}
                  className="text-red-600 hover:text-red-500 font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isRefreshingFiles ? 'Retrying...' : 'Retry'}
                </button>
              </div>
            )}
            {workspaceStatus === 'empty' && (
              <div className="py-8 text-center text-xs text-slate-400">
                No files in workspace
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 shrink-0">
            <button
              onClick={() => handleAddFile()}
              disabled={fileActionsDisabled}
              title={workspaceWritable ? undefined : 'Available once the workspace files have loaded'}
              className="w-full py-2.5 px-4 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 shadow-sm shadow-red-500/20 active:scale-98 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              {fileActionBusy === 'create' ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{fileActionBusy === 'create' ? 'Creating...' : 'New File'}</span>
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={fileActionsDisabled}
              title={workspaceWritable ? undefined : 'Available once the workspace files have loaded'}
              className="w-full py-2.5 px-4 bg-white hover:bg-rose-50/50 text-rose-600 border border-rose-300 font-semibold text-xs rounded-xl flex items-center justify-center gap-2 active:scale-98 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:active:scale-100"
            >
              {fileActionBusy === 'upload' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              <span>{fileActionBusy === 'upload' ? 'Uploading...' : 'Upload File'}</span>
            </button>
            <input type="file" ref={fileInputRef} className="hidden" onChange={handleFileUpload} disabled={fileActionsDisabled} />
          </div>
        </div>

        {/* Workspace Center & Right: Code Editor & Vertical Output Card */}
        <div className="flex-1 flex flex-col md:flex-row gap-2.5 sm:gap-3.5 min-w-0 h-full overflow-hidden">
          {/* Code Editor Card */}
          <div
            className={`bg-white rounded-2xl shadow-sm border border-slate-200/90 flex flex-col overflow-hidden transition-all duration-150 min-h-[200px] ${
              isOutputMaximized
                ? 'hidden md:hidden'
                : 'flex-1 h-full min-w-0'
            }`}
          >
            {/* Tab Bar */}
            <div className="bg-slate-50/70 border-b border-slate-200/80 px-3 pt-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
                {isMvcLab && (
                  <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 mb-1 mr-1.5 shrink-0" role="tablist" aria-label="Centre view">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mvc.mode === 'code'}
                      onClick={() => mvc.setMode('code')}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${mvc.mode === 'code' ? 'bg-rose-50 text-rose-700' : 'text-slate-500 hover:text-slate-800'}`}
                    >
                      <Code2 size={12} /> Code Editor
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mvc.mode === 'final'}
                      onClick={() => mvc.openFinalView()}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${mvc.mode === 'final' ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-800'}`}
                    >
                      <Globe size={12} /> Final View
                    </button>
                  </div>
                )}
                {openFilePaths.map((path) => {
                  if (path === 'chrome-preview') {
                    const isActive = isPreviewTabActive;
                    return (
                      <div
                        key={path}
                        onClick={() => setIsPreviewTabActive(true)}
                        className={`group flex items-center gap-2 px-3 py-1.5 rounded-t-lg cursor-pointer transition-colors shrink-0 text-xs font-semibold ${
                          isActive
                            ? 'bg-white border-t-2 border-t-rose-600 border-x border-slate-200/90 text-slate-900 shadow-xs -mb-[1px]'
                            : 'bg-slate-100/70 hover:bg-slate-200/60 text-slate-600'
                        }`}
                      >
                        <Globe size={13} className="text-emerald-500" />
                        <span className="truncate max-w-[120px]">{browserTitle}</span>
                        <button
                          onClick={(e) => handleCloseFile(e, 'chrome-preview')}
                          className="p-0.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  }

                  const file = files.find((f) => f.path === path);
                  if (!file) return null;
                  const idx = files.findIndex((f) => f.path === path);
                  const isActive = activeFileIndex === idx && !isPreviewTabActive;
                  return (
                    <div
                      key={path}
                      onClick={() => selectFile(idx)}
                      className={`group flex items-center gap-2 px-3.5 py-1.5 rounded-t-lg cursor-pointer transition-colors shrink-0 text-xs font-semibold ${
                        isActive
                          ? 'bg-white border-t-2 border-t-rose-600 border-x border-slate-200/90 text-slate-900 shadow-xs -mb-[1px]'
                          : 'bg-slate-100/70 hover:bg-slate-200/60 text-slate-600'
                      }`}
                    >
                      {getFileIcon(file.name)}
                      <span className="truncate max-w-[130px]">{file.name}</span>
                      <button
                        onClick={(e) => handleCloseFile(e, path)}
                        className="p-0.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}

                <button
                  onClick={() => handleAddFile()}
                  disabled={fileActionsDisabled}
                  className="p-1 hover:bg-slate-200/70 rounded-md text-slate-500 hover:text-slate-800 transition-colors ml-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  title={workspaceWritable ? 'New File' : 'Available once the workspace files have loaded'}
                >
                  <Plus size={15} />
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0 pb-1">
                <button
                  onClick={() => handleSave(true)}
                  disabled={isSaving || !isContentReady}
                  className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors disabled:opacity-50"
                  title="Save File (Ctrl+S)"
                >
                  <Save size={13} />
                  <span>{isSaving ? 'Saving...' : saveSuccess ? 'Saved!' : 'Save'}</span>
                </button>
                <button
                  onClick={handleDownload}
                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-colors"
                  title="Download File"
                >
                  <Download size={14} />
                </button>
              </div>
            </div>

            {/* Monaco Editor Canvas */}
            <div className="bg-[#131722] flex-1 overflow-hidden relative rounded-b-2xl">
              {isMvcLab && mvc.mode === 'final' && (
                // Covers the editor without unmounting it (cursor, undo history and models stay).
                <div className="absolute inset-0 z-10">
                  <MvcFinalView rt={mvc} onBackToCode={() => mvc.setMode('code')} />
                </div>
              )}
              {isPreviewTabActive ? (
                <TestingWorkspace
                  ref={testingWorkspaceRef}
                  session={propSession}
                  sessionId={sessionId}
                  runState={seleniumRunState}
                  setRunState={setSeleniumRunState}
                  onRun={executeCode}
                  onClose={() => handleCloseFile(new MouseEvent('click') as any, 'chrome-preview')}
                  initialAddressUrl={extractedUrl}
                />
              ) : activeFileIndex !== -1 && activeFile ? (
                isContentLoading ? (
                  <div className="flex-1 h-full flex flex-col items-center justify-center gap-3 text-slate-400">
                    <div className="w-8 h-8 border-2 border-white/10 border-t-rose-500 rounded-full animate-spin" />
                    <p className="text-xs uppercase tracking-widest font-semibold">Loading {activeFile.name}...</p>
                  </div>
                ) : (
                  <Editor
                    height="100%"
                    language={activeFile.language}
                    path={modelPathFor(sessionId, activeFile.path)}
                    value={activeFile.content ?? ''}
                    onChange={handleEditorChange}
                    theme="vs-dark"
                    keepCurrentModel
                    onMount={(editor, monaco) => {
                      editorRef.current = editor;
                      monacoRef.current = monaco;
                      // An existing model is reused as-is on mount (the `value` prop only applies
                      // on later changes): make sure it shows this file's loaded content.
                      const shown = filesRef.current[activeFileIndexRef.current];
                      if (
                        shown &&
                        typeof shown.content === 'string' &&
                        !dirtyPathsRef.current.has(shown.path) &&
                        editor.getValue() !== shown.content
                      ) {
                        editor.setValue(shown.content);
                      }
                      try {
                        monaco.editor.defineTheme('lab-dark-theme', {
                          base: 'vs-dark',
                          inherit: true,
                          rules: [],
                          colors: {
                            'editor.background': '#131722',
                            'editorGutter.background': '#131722',
                            'editorLineNumber.foreground': '#4b5563',
                            'editorLineNumber.activeForeground': '#9ca3af',
                          }
                        });
                        monaco.editor.setTheme('lab-dark-theme');
                      } catch (_) {}
                      editor.focus();
                    }}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 14,
                      wordWrap: 'on',
                      scrollBeyondLastLine: false,
                      padding: { top: 16, bottom: 16 },
                      automaticLayout: true,
                      readOnly: !isContentReady || sessionEnded,
                      fontFamily: "'Fira Code', 'Cascadia Code', Consolas, Monaco, monospace",
                      lineNumbers: 'on',
                      renderLineHighlight: 'all',
                    }}
                  />
                )
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center text-slate-400">
                  <Code2 className="w-12 h-12 text-slate-600 mb-3" />
                  <p className="text-sm font-semibold text-slate-300">No file open</p>
                  <p className="text-xs text-slate-500 mt-1">Select a file from the left sidebar or create a new file to get started.</p>
                </div>
              )}
            </div>
          </div>

          {/* Draggable Vertical Splitter Bar (between Editor and Output) */}
          {!isOutputMaximized && !isOutputCollapsed && (
            <div
              onMouseDown={handleSplitterMouseDown}
              onTouchStart={handleSplitterTouchStart}
              onDoubleClick={() => {
                setIsOutputCollapsed(false);
                setIsOutputMaximized(false);
                setOutputWidth(420);
                try {
                  localStorage.setItem('vlab.ide.outputWidth', '420');
                } catch (_) {}
              }}
              className="group relative hidden md:flex items-center justify-center w-3 -mx-1 cursor-col-resize z-20 select-none transition-colors"
              title="Drag left or right to resize Output panel (Double-click to reset to 420px)"
            >
              <div className="h-full w-[2px] rounded-full bg-slate-200/90 group-hover:bg-rose-400 group-active:bg-rose-600 transition-colors flex items-center justify-center">
                <div className="py-3 px-0.5 bg-white group-hover:bg-rose-50 border border-slate-300 group-hover:border-rose-400 rounded-full shadow-xs flex flex-col items-center gap-1 transition-all">
                  <div className="w-1.5 h-1.5 rounded-full bg-slate-400 group-hover:bg-rose-500" />
                  <div className="w-1.5 h-1.5 rounded-full bg-slate-400 group-hover:bg-rose-500" />
                  <div className="w-1.5 h-1.5 rounded-full bg-slate-400 group-hover:bg-rose-500" />
                </div>
              </div>
            </div>
          )}

          {/* Right: Output Card (Vertical) */}
          {isOutputCollapsed ? (
            <div
              onClick={() => setIsOutputCollapsed(false)}
              className="h-10 md:h-full w-full md:w-11 bg-white rounded-2xl shadow-sm border border-slate-200/90 flex md:flex-col items-center justify-between p-2 cursor-pointer hover:bg-slate-50 hover:border-rose-300 transition-all shrink-0 group select-none"
              title="Click to expand Output panel"
            >
              <div className="flex md:flex-col items-center gap-2">
                <div className="p-1.5 rounded-lg bg-rose-50 text-rose-600 group-hover:bg-rose-100 transition-colors">
                  <FileText size={15} />
                </div>
                <span className="text-[11px] font-bold text-slate-700 tracking-wider md:[writing-mode:vertical-rl] md:rotate-180 uppercase">
                  Output
                </span>
                {terminalOutput.status === 'running' && (
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                )}
              </div>
              <div className="p-1 rounded-md text-slate-400 group-hover:text-rose-600 transition-colors">
                <ChevronLeft size={15} className="hidden md:block" />
                <ChevronDown size={15} className="block md:hidden" />
              </div>
            </div>
          ) : (
            <div
              style={{
                ['--output-w' as any]: `${outputWidth}px`,
              }}
              className={`bg-white rounded-2xl shadow-sm border border-slate-200/90 flex flex-col overflow-hidden transition-all duration-150 shrink-0 ${
                isOutputMaximized
                  ? 'w-full h-full flex-1'
                  : 'w-full md:w-[var(--output-w)] md:min-w-[280px] md:max-w-[70%] h-[320px] md:h-full'
              }`}
            >
              {isMvcLab ? (
                <MvcOutputPanel
                  rt={mvc}
                  onOpenDiagnostic={openDiagnostic}
                  headerControls={
                    <>
                      <button
                        onClick={() => {
                          setIsOutputCollapsed(false);
                          setIsOutputMaximized((prev) => !prev);
                        }}
                        className="text-slate-500 hover:text-slate-800 text-xs p-1.5 rounded hover:bg-slate-200/70 transition-colors cursor-pointer"
                        title={isOutputMaximized ? "Restore size" : "Maximize size"}
                      >
                        {isOutputMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                      </button>
                      <button
                        onClick={() => {
                          setIsOutputMaximized(false);
                          setIsOutputCollapsed((prev) => !prev);
                        }}
                        className="text-slate-500 hover:text-slate-800 text-xs p-1.5 rounded hover:bg-slate-200/70 transition-colors cursor-pointer"
                        title={isOutputCollapsed ? "Expand output" : "Collapse output"}
                      >
                        <ChevronRight size={14} className="hidden md:block" />
                        <ChevronDown size={14} className="block md:hidden" />
                      </button>
                    </>
                  }
                />
              ) : (
              <>
              {/* Output Header */}
              <div className="bg-slate-50/70 border-b border-slate-200/80 px-3 sm:px-4 flex items-center justify-between shrink-0 h-10">
                <div className="flex items-center gap-3 sm:gap-4 h-full">
                  <button
                    onClick={() => {
                      setOutputTab('output');
                      if (isOutputCollapsed) setIsOutputCollapsed(false);
                    }}
                    className={`border-b-2 h-full px-2 flex items-center gap-2 text-xs font-bold transition-colors -mb-[1px] cursor-pointer ${
                      outputTab === 'output' ? 'border-rose-600 text-rose-600' : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <FileText size={14} className={outputTab === 'output' ? 'text-rose-600' : 'text-slate-400'} />
                    <span>Output</span>
                  </button>

                  {terminalOutput.plotHtml && (
                    <button
                      onClick={() => {
                        setOutputTab('plot');
                        if (isOutputCollapsed) setIsOutputCollapsed(false);
                      }}
                      className={`border-b-2 h-full px-2 flex items-center gap-2 text-xs font-bold transition-colors -mb-[1px] cursor-pointer ${
                        outputTab === 'plot' ? 'border-rose-600 text-rose-600' : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <LineChart size={14} className={outputTab === 'plot' ? 'text-rose-600' : 'text-slate-400'} />
                      <span>Graph / Plot</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    </button>
                  )}

                  {isTerminalTabSupported && (
                    <button
                      onClick={() => {
                        setHasOpenedTerminal(true);
                        setOutputTab('terminal');
                        if (isOutputCollapsed) setIsOutputCollapsed(false);
                      }}
                      className={`border-b-2 h-full px-2 flex items-center gap-2 text-xs font-bold transition-colors -mb-[1px] cursor-pointer ${
                        outputTab === 'terminal' ? 'border-rose-600 text-rose-600' : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <TerminalIcon size={14} className={outputTab === 'terminal' ? 'text-rose-600' : 'text-slate-400'} />
                      <span>Terminal</span>
                    </button>
                  )}

                  {isAndroid && (
                    <button
                      onClick={() => {
                        setOutputTab('logs');
                        if (isOutputCollapsed) setIsOutputCollapsed(false);
                      }}
                      className={`border-b-2 h-full px-2 flex items-center gap-2 text-xs font-bold transition-colors -mb-[1px] cursor-pointer ${
                        outputTab === 'logs' ? 'border-rose-600 text-rose-600' : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <TerminalIcon size={14} className={outputTab === 'logs' ? 'text-rose-600' : 'text-slate-400'} />
                      <span>Build Logs</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5">
                  {outputTab === 'plot' && terminalOutput.plotHtml && (
                    <button
                      onClick={() => {
                        const blob = new Blob([normalizePlotHtml(terminalOutput.plotHtml!)], { type: 'text/html' });
                        const url = URL.createObjectURL(blob);
                        window.open(url, '_blank');
                      }}
                      className="text-slate-500 hover:text-slate-800 text-xs flex items-center gap-1 py-1 px-2 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Open graph in full new window"
                    >
                      <ExternalLink size={12} />
                      <span className="hidden sm:inline">Full Window</span>
                    </button>
                  )}
                  {outputTab === 'logs' && (
                    <button
                      onClick={handleCopyLogs}
                      className="text-slate-500 hover:text-slate-800 text-xs flex items-center gap-1 py-1 px-2 rounded hover:bg-slate-100 transition-colors"
                    >
                      {copiedLogs ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setTerminalOutput({
                        command: resolveRunTarget({
                          labId,
                          labType,
                          fileName: activeFile?.name,
                          fileLanguage: activeFile?.language,
                          selectedLanguage: selectedLang || undefined,
                          isAndroid,
                          isDotnet,
                          isSelenium: effectiveIsSelenium,
                        }).commandText,
                        output: '',
                        plotHtml: null,
                        status: 'idle'
                      });
                      setOutputTab('output');
                      setConsoleSession(null);
                    }}
                    className="text-slate-400 hover:text-slate-700 text-xs flex items-center gap-1 py-1 px-2 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                    title="Clear Terminal Output"
                  >
                    <RotateCcw size={12} />
                    <span>Clear</span>
                  </button>

                  <div className="h-4 w-[1px] bg-slate-300 mx-0.5" />

                  {/* Maximize / Restore Toggle */}
                  <button
                    onClick={() => {
                      setIsOutputCollapsed(false);
                      setIsOutputMaximized((prev) => !prev);
                    }}
                    className="text-slate-500 hover:text-slate-800 text-xs p-1.5 rounded hover:bg-slate-200/70 transition-colors cursor-pointer"
                    title={isOutputMaximized ? "Restore size" : "Maximize size"}
                  >
                    {isOutputMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  </button>

                  {/* Collapse / Expand Toggle */}
                  <button
                    onClick={() => {
                      setIsOutputMaximized(false);
                      setIsOutputCollapsed((prev) => !prev);
                    }}
                    className="text-slate-500 hover:text-slate-800 text-xs p-1.5 rounded hover:bg-slate-200/70 transition-colors cursor-pointer"
                    title={isOutputCollapsed ? "Expand output" : "Collapse output"}
                  >
                    <ChevronRight size={14} className="hidden md:block" />
                    <ChevronDown size={14} className="block md:hidden" />
                  </button>
                </div>
              </div>

              {/* Output Screen. One scroll area (the output itself) and a status line pinned below
                  it: the old layout nested two scroll containers without min-h-0, which left a
                  large empty gap, double scrollbars and clipped output. Long lines wrap instead of
                  scrolling sideways; the program's own line breaks are kept. */}
              <div className="bg-[#131722] flex-1 min-h-0 flex flex-col rounded-b-2xl overflow-hidden font-mono text-xs sm:text-sm text-slate-100 select-text">
                {isTerminalTabSupported && hasOpenedTerminal && propSession && (
                  <div className={outputTab === 'terminal' ? 'flex-1 min-h-0 relative flex flex-col' : 'hidden'}>
                    <Terminal session={propSession} hideHeader={true} isActive={outputTab === 'terminal'} sessionEnded={sessionEnded} />
                  </div>
                )}
                {outputTab === 'terminal' ? null : outputTab === 'plot' && terminalOutput.plotHtml ? (
                  <div className="flex-1 min-h-0 p-2 flex flex-col">
                    <div className="relative w-full flex-1 min-h-0 flex flex-col bg-white rounded-xl overflow-hidden shadow-inner">
                      <iframe
                        srcDoc={normalizePlotHtml(terminalOutput.plotHtml)}
                        className="w-full h-full flex-1 border-0 bg-white"
                        title="Interactive Plot"
                        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                      />
                    </div>
                  </div>
                ) : outputTab === 'preview' && webPreviewCode ? (
                  <div className="flex-1 min-h-0 p-2">
                    <iframe
                      srcDoc={webPreviewCode}
                      className="w-full h-full border-0 bg-white rounded-lg"
                      title="Web Preview"
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    />
                  </div>
                ) : outputTab === 'logs' ? (
                  <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3">
                    <pre className={`${OUTPUT_PRE_CLASS} text-slate-300`}>{androidBuildLogs}</pre>
                  </div>
                ) : (
                  <>
                    <div ref={outputScrollRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 pt-3 pb-2">
                      {/* Command Prompt line */}
                      <div className="text-sky-400 font-semibold mb-1.5 font-mono wrap-anywhere">
                        $ {terminalOutput.command || resolveRunTarget({
                          labId,
                          labType,
                          fileName: activeFile?.name,
                          fileLanguage: activeFile?.language,
                          selectedLanguage: selectedLang || undefined,
                          isAndroid,
                          isDotnet,
                          isSelenium: effectiveIsSelenium,
                        }).commandText}
                      </div>

                      {/* Interactive graph notification banner */}
                      {terminalOutput.plotHtml && (
                        <div className="my-2 p-2.5 bg-slate-800/90 border border-slate-700/80 rounded-xl flex items-center justify-between gap-3 shadow-xs font-sans">
                          <div className="flex items-center gap-2.5 text-xs text-slate-200 min-w-0">
                            <LineChart size={16} className="text-emerald-400 shrink-0" />
                            <span className="truncate">Interactive graph generated successfully</span>
                          </div>
                          <button
                            onClick={() => setOutputTab('plot')}
                            className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            <span>View Graph</span>
                            <ExternalLink size={12} />
                          </button>
                        </div>
                      )}

                      {/* Console / Terminal output content */}
                      {consoleSession?.active ? (
                        <>
                          {consoleSession.output && (
                            <pre className={`${OUTPUT_PRE_CLASS} text-slate-100`}>{consoleSession.output}</pre>
                          )}
                          {consoleSession.error && !(lastRun?.outcome === 'build_failed' && lastRun.diagnostics.some((d) => d.severity === 'error')) && (
                            <pre className={`${OUTPUT_PRE_CLASS} text-rose-400 mt-1.5`}>{consoleSession.error}</pre>
                          )}
                          {needsInput && !sessionEnded && (
                            <form onSubmit={handleTerminalConsoleSubmit} className="flex items-center gap-2 mt-1.5">
                              <span className="text-yellow-400 font-mono text-sm">&gt;</span>
                              <input
                                type="text"
                                value={consoleInputValue}
                                onChange={(e) => setConsoleInputValue(e.target.value)}
                                className="flex-1 min-w-0 bg-transparent border-b border-rose-500/60 focus:border-rose-500 outline-none text-yellow-300 font-mono text-xs sm:text-sm py-0.5"
                                placeholder="Type input and press Enter"
                                autoFocus
                              />
                              <button
                                type="submit"
                                className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
                              >
                                Send
                              </button>
                            </form>
                          )}
                          {!needsInput && !consoleSession.isRunning && consoleSession.success && !consoleSession.output && (
                            <div className="text-slate-500 text-xs italic">(Program finished with no output)</div>
                          )}
                        </>
                      ) : (
                        <>
                          {cleanDotnetOutput(terminalOutput.output) ? (
                            <pre className={`${OUTPUT_PRE_CLASS} text-slate-100`}>{cleanDotnetOutput(terminalOutput.output)}</pre>
                          ) : terminalOutput.status === 'success' ? (
                            <div className="text-slate-500 text-xs italic">(Program finished with no output)</div>
                          ) : null}
                          {cleanDotnetOutput(terminalOutput.error || '') && (
                            <pre className={`${OUTPUT_PRE_CLASS} text-rose-400 mt-1.5`}>{cleanDotnetOutput(terminalOutput.error || '')}</pre>
                          )}
                          {terminalOutput.status === 'idle' && !cleanDotnetOutput(terminalOutput.output) && !cleanDotnetOutput(terminalOutput.error || '') && !isRunning && (
                            <div className="text-slate-500 text-xs italic">Click &quot;Run&quot; to execute your program.</div>
                          )}
                        </>
                      )}

                      {/* Compiler diagnostics (.NET): file(line,col): error CODE: message. Click to open. */}
                      {!isRunning && lastRun && lastRun.diagnostics.length > 0 && (
                        <div className="mt-2">
                          {lastRun.outcome === 'build_failed' && (
                            <div className="flex items-center gap-1.5 text-rose-400 text-xs font-sans font-semibold mb-1">
                              <AlertTriangle size={13} className="shrink-0" />
                              <span>
                                Build failed with {lastRun.diagnostics.filter((d) => d.severity === 'error').length} error(s). The program was not run.
                              </span>
                            </div>
                          )}
                          <ul className="m-0 p-0 list-none">
                            {lastRun.diagnostics.map((d, i) => (
                              <li key={`${d.file}:${d.line}:${d.column}:${d.code}:${i}`}>
                                <button
                                  type="button"
                                  disabled={!d.file}
                                  onClick={() => d.file && openDiagnostic(d.file, d.line, d.column)}
                                  title={d.file ? `Open ${d.file}${d.line ? ` at line ${d.line}` : ''}` : undefined}
                                  className={`w-full text-left rounded px-1.5 -mx-1.5 py-0.5 leading-relaxed whitespace-pre-wrap wrap-anywhere ${
                                    d.severity === 'error' ? 'text-rose-400' : 'text-amber-300'
                                  } ${d.file ? 'hover:bg-white/5 cursor-pointer' : 'cursor-default'}`}
                                >
                                  {formatRunDiagnostic(d)}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {/* Status line, pinned below the output */}
                    {(() => {
                      const running = isRunning || Boolean(consoleSession?.active && consoleSession.isRunning);
                      if (!running && consoleSession?.active && needsInput) {
                        return (
                          <div className="shrink-0 px-4 py-2 border-t border-slate-800/80 flex items-center gap-2 text-amber-400 font-sans font-medium text-xs">
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                            <span>Waiting for input...</span>
                          </div>
                        );
                      }
                      const outcome: RunOutcome | null =
                        lastRun?.outcome ?? (terminalOutput.status === 'success' ? 'success' : terminalOutput.status === 'error' ? 'error' : null);
                      const label = running && runPhase === 'saving'
                        ? 'Saving files...'
                        : runStatusLabel({ running, compiled: isDotnet, outcome, exitCode: lastRun?.exitCode });
                      if (!label) return null;
                      const tone = running ? 'text-amber-400' : outcome === 'success' ? 'text-emerald-400' : 'text-rose-400';
                      return (
                        <div className={`shrink-0 px-4 py-2 border-t border-slate-800/80 flex items-center gap-2 font-sans font-medium text-xs ${tone}`}>
                          {running ? (
                            <RotateCw size={13} className="animate-spin" />
                          ) : outcome === 'success' ? (
                            <CheckCircle2 size={14} />
                          ) : (
                            <XCircle size={14} />
                          )}
                          <span>{label}</span>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
              </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* .NET Subtype Switch Confirmation Modal */}
      {showSwitchConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-100 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                pendingSubtype === 'mvc' ? 'bg-indigo-50 text-indigo-600' : 'bg-red-50 text-red-600'
              }`}>
                {pendingSubtype === 'mvc' ? <Globe size={22} /> : <TerminalIcon size={22} />}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Switch to .NET {pendingSubtype === 'mvc' ? 'MVC Web App' : 'Console App'}?
                </h3>
                <p className="text-xs text-slate-500">
                  Keep container running without restart or token loss.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3.5 text-xs text-slate-600 leading-relaxed">
              <p>
                Switching opens your{' '}
                <strong className="text-slate-800">
                  {pendingSubtype === 'mvc' ? 'MVC Web Application' : 'Console Application'}
                </strong>{' '}
                project (its starter template the first time). Your current project is saved and kept, and comes back when you switch again.
              </p>
              <p className="mt-1 text-slate-500">
                Your container session remains active without waiting for stop/start cycles.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowSwitchConfirmModal(false);
                  setPendingSubtype(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSubtypeSwitch}
                className={`flex items-center gap-2 px-5 py-2 text-xs font-bold text-white rounded-xl shadow-sm transition-all cursor-pointer active:scale-95 ${
                  pendingSubtype === 'mvc'
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 shadow-indigo-500/20'
                    : 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 shadow-red-500/20'
                }`}
              >
                <span>Confirm Switch</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <SeleniumExecutionDialog
        open={isSeleniumDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsSeleniumDialogOpen(false);
            if (seleniumResolve) {
              seleniumResolve(null as any);
              setSeleniumResolve(null);
            }
          }
        }}
        onConfirm={(mode) => {
          setIsSeleniumDialogOpen(false);
          if (seleniumResolve) {
            seleniumResolve(mode);
            setSeleniumResolve(null);
          }
        }}
      />
    </div>
  );
};

export default CloudEditor;
