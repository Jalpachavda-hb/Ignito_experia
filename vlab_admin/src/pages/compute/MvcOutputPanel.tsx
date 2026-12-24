// Output panel of the ASP.NET Core MVC lab: Build Output, Application Logs and Errors. The website
// itself is shown in the centre pane's Final View (MvcFinalView.tsx).
// Build status and application status are shown separately: a successful build is not "running".
import React from 'react';
import { AlertTriangle, Hammer, RotateCw, Square, Terminal as TerminalIcon, XCircle } from 'lucide-react';
import {
  appStatusChip,
  buildStatusChip,
  diagnosticsOf,
  type MvcDiagnostic,
  type StatusChip,
} from './mvcRuntime';
import type { MvcRuntimeApi, MvcTab } from './useMvcRuntime';

const toneClass: Record<StatusChip['tone'], string> = {
  neutral: 'bg-slate-100 text-slate-600 border-slate-200',
  progress: 'bg-amber-50 text-amber-700 border-amber-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200',
  warning: 'bg-orange-50 text-orange-700 border-orange-200',
};
const dotClass: Record<StatusChip['tone'], string> = {
  neutral: 'bg-slate-400',
  progress: 'bg-amber-500 animate-pulse',
  success: 'bg-emerald-500',
  error: 'bg-rose-500',
  warning: 'bg-orange-500',
};

const Chip = ({ prefix, chip }: { prefix: string; chip: StatusChip }) => (
  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${toneClass[chip.tone]}`}>
    <span className={`w-1.5 h-1.5 rounded-full ${dotClass[chip.tone]}`} />
    <span className="text-slate-500 font-medium">{prefix}</span>
    {chip.label}
  </span>
);

interface Props {
  rt: MvcRuntimeApi;
  /** Maximize / collapse buttons of the surrounding card. */
  headerControls?: React.ReactNode;
  onOpenDiagnostic?: (file: string, line: number | null, column: number | null) => void;
}

const TABS: { id: MvcTab; label: string; icon: React.ReactNode }[] = [
  { id: 'build', label: 'Build Output', icon: <Hammer size={14} /> },
  { id: 'logs', label: 'Application Logs', icon: <TerminalIcon size={14} /> },
  { id: 'errors', label: 'Errors', icon: <AlertTriangle size={14} /> },
];

export const MvcOutputPanel: React.FC<Props> = ({ rt, headerControls, onOpenDiagnostic }) => {
  const { view, busy, phase, tab, setTab, logs, logsLoading, localError, buildOutdated } = rt;
  const buildChip = buildStatusChip(view.build, busy, phase, buildOutdated);
  const appChip = appStatusChip(view.app, busy, phase);
  const diagnostics = diagnosticsOf(view.build);
  const errorCount = (view.build.errorCount || 0) + (['failed', 'runtime_error'].includes(view.app.status) ? 1 : 0) + (localError ? 1 : 0);

  const project = view.project || view.build.project;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Tabs */}
      <div className="bg-slate-50/70 border-b border-slate-200/80 px-2 sm:px-3 flex items-center justify-between shrink-0 h-10 gap-2">
        <div className="flex items-center gap-1 sm:gap-2 h-full overflow-x-auto min-w-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`border-b-2 h-full px-1.5 sm:px-2 flex items-center gap-1.5 text-xs font-bold transition-colors -mb-[1px] cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'border-rose-600 text-rose-600' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span className={tab === t.id ? 'text-rose-600' : 'text-slate-400'}>{t.icon}</span>
              <span>{t.label}</span>
              {t.id === 'errors' && errorCount > 0 && (
                <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] leading-[18px] text-center">{errorCount}</span>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 shrink-0">{headerControls}</div>
      </div>

      {/* Status strip: build and application are independent */}
      <div className="px-3 py-2 border-b border-slate-200/80 bg-white flex flex-wrap items-center gap-2 shrink-0">
        <Chip prefix="Build:" chip={buildChip} />
        <Chip prefix="App:" chip={appChip} />
        {project && <span className="text-[11px] text-slate-500 font-mono truncate max-w-[220px]" title={project}>{project}</span>}
        {['running', 'unreachable', 'starting'].includes(view.app.status) && (
          <span className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => rt.run(true)}
              disabled={!!busy}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              title="Save, rebuild if needed and restart the application"
            >
              <RotateCw size={11} /> Restart
            </button>
            <button
              type="button"
              onClick={() => rt.stop()}
              disabled={!!busy}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-200 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              title="Stop the web application (the lab keeps running)"
            >
              <Square size={10} className="fill-rose-600" /> Stop App
            </button>
          </span>
        )}
      </div>

      <div className={`bg-[#131722] flex-1 min-h-0 px-4 py-3 font-mono text-xs sm:text-sm text-slate-100 overflow-y-auto overflow-x-hidden wrap-anywhere rounded-b-2xl select-text`}>
        {tab === 'build' && (
          <div>
            <div className="text-sky-400 font-semibold mb-2">$ dotnet build {project || '<project>.csproj'}</div>
            {localError && !view.build.output && <pre className="whitespace-pre-wrap text-rose-400 m-0">{localError}</pre>}
            {view.build.output ? (
              <pre className="whitespace-pre-wrap leading-relaxed m-0 text-slate-200">{view.build.output}</pre>
            ) : busy && busy !== 'stop' ? (
              <div className="text-amber-400 text-xs flex items-center gap-2"><RotateCw size={13} className="animate-spin" /> {phase === 'saving' ? 'Saving files...' : 'Building... (the first build restores NuGet packages and can take a minute)'}</div>
            ) : view.build.status === 'not_started' && !localError ? (
              <div className="text-slate-500 text-xs italic">Click "Run" to build your project and start it. Compiler output appears here.</div>
            ) : null}
            {view.build.message && view.build.status !== 'building' && (
              <div className={`mt-3 pt-2 border-t border-slate-800 text-xs font-sans font-semibold ${view.build.status === 'succeeded' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {view.build.status === 'succeeded' ? 'Build Successful' : 'Build Failed'} — {view.build.message}
                {typeof view.build.durationMs === 'number' && <span className="text-slate-500 font-normal"> ({(view.build.durationMs / 1000).toFixed(1)} s)</span>}
              </div>
            )}
          </div>
        )}

        {tab === 'logs' && (
          <div className="flex flex-col h-full">
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="text-sky-400 font-semibold truncate">$ dotnet run --project {project || '<project>.csproj'}</div>
              <button
                type="button"
                onClick={() => rt.refreshLogs()}
                disabled={logsLoading}
                className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-sans font-semibold text-slate-300 hover:text-white hover:bg-slate-700/60 disabled:opacity-50"
                title="Read the latest application output"
              >
                <RotateCw size={12} className={logsLoading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>
            {logs ? (
              <pre className="whitespace-pre-wrap leading-relaxed m-0 text-slate-200 flex-1">{logs}</pre>
            ) : busy === 'run' ? (
              <div className="text-amber-400 text-xs flex items-center gap-2"><RotateCw size={13} className="animate-spin" /> {phase === 'starting' || phase === 'checking' ? 'Starting Application...' : phase === 'saving' ? 'Saving...' : 'Building...'}</div>
            ) : (
              <div className="text-slate-500 text-xs italic">Click "Run" to start your web application. Its console output appears here.</div>
            )}
            {view.app.message && !busy && (
              <div className={`mt-3 pt-2 border-t border-slate-800 text-xs font-sans font-semibold ${view.app.status === 'running' ? 'text-emerald-400' : ['failed', 'runtime_error'].includes(view.app.status) ? 'text-rose-400' : 'text-slate-400'}`}>
                {view.app.message}
              </div>
            )}
          </div>
        )}

        {tab === 'errors' && (
          <div className="font-sans space-y-3">
            {localError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex gap-2"><XCircle size={14} className="shrink-0 mt-0.5" />{localError}</div>
            )}
            {['failed', 'runtime_error', 'unreachable'].includes(view.app.status) && view.app.message && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs">
                <div className="font-bold text-rose-300 mb-1">{view.app.status === 'runtime_error' ? 'Runtime Error' : view.app.status === 'unreachable' ? 'Preview Unreachable' : 'Application Failed'}{view.app.errorCode ? ` (${view.app.errorCode})` : ''}</div>
                <div className="text-rose-200">{view.app.message}</div>
                {view.app.status !== 'unreachable' && (
                  <button type="button" onClick={() => setTab('logs')} className="mt-2 text-[11px] font-semibold text-sky-300 hover:text-sky-200">Open Application Logs →</button>
                )}
              </div>
            )}
            {view.build.status === 'failed' && !diagnostics.length && view.build.message && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">{view.build.message}</div>
            )}
            {diagnostics.length > 0 ? (
              <ul className="space-y-1.5">
                {diagnostics.map((d: MvcDiagnostic, i) => (
                  <li key={`${d.code}-${d.file}-${d.line}-${i}`}>
                    <button
                      type="button"
                      disabled={!d.file || !onOpenDiagnostic}
                      onClick={() => d.file && onOpenDiagnostic?.(d.file, d.line, d.column)}
                      className="w-full text-left p-2 rounded-lg hover:bg-slate-800/70 disabled:hover:bg-transparent flex gap-2 text-xs"
                    >
                      {d.severity === 'error' ? <XCircle size={14} className="text-rose-400 shrink-0 mt-0.5" /> : <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />}
                      <span className="min-w-0">
                        <span className={d.severity === 'error' ? 'text-rose-300 font-semibold' : 'text-amber-300 font-semibold'}>{d.code}</span>{' '}
                        <span className="text-slate-200">{d.message}</span>
                        {d.file && (
                          <span className="block font-mono text-[11px] text-slate-400 truncate">
                            {d.file}{d.line ? `:${d.line}` : ''}{d.column ? `:${d.column}` : ''}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : !localError && !['failed', 'runtime_error', 'unreachable'].includes(view.app.status) && view.build.status !== 'failed' ? (
              <div className="text-slate-500 text-xs italic">No errors.</div>
            ) : null}
          </div>
        )}

      </div>
    </div>
  );
};

export default MvcOutputPanel;
