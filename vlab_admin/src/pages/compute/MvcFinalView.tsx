// Final View of the ASP.NET Core MVC lab: the student's running website, rendered by Kestrel in
// the lab container and loaded through the authenticated preview proxy, shown full size in the
// centre pane like a finished brochure. No address bar, no browser chrome, no source code, and it
// never opens a separate browser tab. Razor runs on the server; nothing is rendered client-side.
import React, { useEffect, useRef, useState } from 'react';
import { Code2, Globe, Maximize2, Minimize2, Monitor, RotateCw, Smartphone, Tablet, XCircle } from 'lucide-react';
import {
  appStatusChip,
  previewStatusChip,
  PREVIEW_NOT_RUNNING_MESSAGE,
  VIEWPORT_WIDTHS,
  type MvcViewport,
  type StatusChip,
} from './mvcRuntime';
import type { MvcRuntimeApi } from './useMvcRuntime';

const LOAD_TIMEOUT_MS = 90_000;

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

const VIEWPORTS: { id: MvcViewport; label: string; icon: React.ReactNode }[] = [
  { id: 'desktop', label: 'Desktop (full width)', icon: <Monitor size={14} /> },
  { id: 'tablet', label: 'Tablet (768 px)', icon: <Tablet size={14} /> },
  { id: 'mobile', label: 'Mobile (390 px)', icon: <Smartphone size={14} /> },
];

interface Props {
  rt: MvcRuntimeApi;
  onBackToCode: () => void;
}

export const MvcFinalView: React.FC<Props> = ({ rt, onBackToCode }) => {
  const { view, busy, phase, preview, previewStatus, previewMessage } = rt;
  const [viewport, setViewport] = useState<MvcViewport>('desktop');
  const [fullscreen, setFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const width = VIEWPORT_WIDTHS[viewport];

  // A page that never finishes loading is reported, never left as a blank frame.
  const { markPreviewFailed } = rt;
  useEffect(() => {
    if (previewStatus !== 'loading' || !preview) return;
    const t = setTimeout(
      () => markPreviewFailed('The website did not finish loading. Check the Application Logs, then click Refresh Preview.'),
      LOAD_TIMEOUT_MS,
    );
    return () => clearTimeout(t);
  }, [previewStatus, preview, markPreviewFailed]);

  // Real fullscreen when the browser allows it; Esc (or the button) leaves it.
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      setFullscreen((f) => !f); // fullscreen API blocked: fill the window instead
    }
  };

  const appChip = appStatusChip(view.app, busy, phase);
  const previewChip = previewStatusChip(previewStatus);
  const starting = busy === 'run';

  return (
    <div
      ref={containerRef}
      className={`flex flex-col bg-white ${fullscreen && !document.fullscreenElement ? 'fixed inset-0 z-[100]' : 'h-full w-full'}`}
    >
      {/* Slim control strip: status and view controls only (no address bar, no navigation chrome) */}
      <div className="h-10 shrink-0 px-2 sm:px-3 flex items-center gap-2 border-b border-slate-200 bg-slate-50/80">
        <button
          type="button"
          onClick={onBackToCode}
          className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
          title="Back to the code editor"
        >
          <Code2 size={14} /> <span className="hidden sm:inline">Code</span>
        </button>
        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><Globe size={14} className="text-sky-600" /> Final View</span>
        <span className="hidden md:flex items-center gap-1.5 ml-1">
          <Chip prefix="App:" chip={appChip} />
          <Chip prefix="Preview:" chip={previewChip} />
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <div className="hidden sm:flex items-center rounded-lg border border-slate-200 bg-white p-0.5 mr-1" role="group" aria-label="Viewport width">
            {VIEWPORTS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewport(v.id)}
                className={`p-1 rounded-md ${viewport === v.id ? 'bg-sky-50 text-sky-700' : 'text-slate-400 hover:text-slate-700'}`}
                title={v.label}
                aria-pressed={viewport === v.id}
              >
                {v.icon}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => rt.refreshPreview()}
            disabled={!view.previewAvailable || previewStatus === 'loading' || !!busy}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40"
            title="Reload the website from your running application"
          >
            <RotateCw size={13} className={previewStatus === 'loading' ? 'animate-spin' : ''} /> <span className="hidden lg:inline">Refresh Preview</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* The website: full size, scrolls both ways when it is wider/taller than the pane */}
      <div className={`relative flex-1 min-h-0 overflow-auto ${width ? 'bg-slate-200/70' : 'bg-white'}`}>
        {preview ? (
          <div className={width ? 'h-full flex justify-center py-3' : 'h-full'}>
            <iframe
              key={preview.base}
              src={preview.base}
              title="Final View: your running MVC website"
              onLoad={rt.markPreviewLoaded}
              style={width ? { width, minWidth: width } : undefined}
              className={`border-0 bg-white h-full ${width ? 'shadow-lg rounded-md' : 'w-full'}`}
              // Same isolation the proxy enforces: student pages never share the platform origin.
              {...(preview.sandbox ? { sandbox: 'allow-scripts allow-forms allow-modals allow-downloads' } : {})}
              referrerPolicy="no-referrer"
            />
          </div>
        ) : null}

        {(previewStatus === 'loading' || starting) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/85 backdrop-blur-[1px]">
            <div className="w-9 h-9 border-2 border-slate-200 border-t-sky-600 rounded-full animate-spin" />
            <p className="text-xs font-semibold text-slate-600">{starting ? 'Starting your application...' : 'Loading your website...'}</p>
          </div>
        )}

        {!preview && !starting && previewStatus !== 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 gap-3">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center border ${previewStatus === 'failed' ? 'bg-rose-50 border-rose-100 text-rose-600' : 'bg-sky-50 border-sky-100 text-sky-600'}`}>
              {previewStatus === 'failed' ? <XCircle size={22} /> : <Globe size={22} />}
            </div>
            <p className="text-sm font-semibold text-slate-700 max-w-md">
              {previewStatus === 'failed' ? previewMessage || 'The website could not be loaded.' : view.previewAvailable ? 'Your application is running.' : PREVIEW_NOT_RUNNING_MESSAGE}
            </p>
            {previewStatus === 'failed' || view.previewAvailable ? (
              <button type="button" onClick={() => rt.refreshPreview()} disabled={!view.previewAvailable} className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5">
                <RotateCw size={13} /> {view.previewAvailable ? 'Load Website' : 'Try Again'}
              </button>
            ) : (
              <p className="text-xs text-slate-500">Click <b>Build</b>, then <b>Run</b>, then <b>Final View</b>.</p>
            )}
          </div>
        )}

        {preview && previewStatus === 'failed' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 max-w-md px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold shadow">
            {previewMessage}
          </div>
        )}
      </div>
    </div>
  );
};

export default MvcFinalView;
