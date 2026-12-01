import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { io } from 'socket.io-client';
import { getApiOrigin } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import '@xterm/xterm/css/xterm.css';
import { Terminal as TerminalIcon, X, Plus, Power, ArrowLeft, RefreshCw, Clock } from 'lucide-react';

const TerminalInstance = forwardRef(({ session, isActive, onTerminalCommand, isLabBusy, inputDisabled = false }: { session: any, isActive: boolean, onTerminalCommand?: () => void, isLabBusy?: boolean, inputDisabled?: boolean }, ref) => {
  const [terminalState, setTerminalState] = useState('initializing');
  const [statusMessage, setStatusMessage] = useState('Connecting...');

  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<any>(null);
  const socketRef = useRef<any>(null);
  const fitAddonRef = useRef<any>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  // The lab session ended: keep the scrollback readable, accept no more input.
  const inputDisabledRef = useRef(inputDisabled);
  inputDisabledRef.current = inputDisabled;
  // Last size sent to the container shell (resize events are only sent when it changes).
  const lastSizeRef = useRef<{ cols: number; rows: number } | null>(null);

  /** Fit the terminal to its (padded) container and tell the shell, only if the size changed. */
  const fitAndSync = () => {
    const term = xtermRef.current;
    const fit = fitAddonRef.current;
    const el = terminalRef.current;
    // A hidden tab has no size: fitting it would shrink the shell to 1 column.
    if (!term || !fit || !el || !isActiveRef.current || el.clientWidth === 0 || el.clientHeight === 0) return;
    try {
      fit.fit();
    } catch {
      return;
    }
    const size = { cols: term.cols, rows: term.rows };
    const last = lastSizeRef.current;
    if (last && last.cols === size.cols && last.rows === size.rows) return;
    lastSizeRef.current = size;
    socketRef.current?.emit('terminal-resize', size);
  };

  useImperativeHandle(ref, () => ({
    runFile: (file: any) => {
      if (socketRef.current && terminalState === 'ready') {
        socketRef.current.emit('terminal-run-file', {
          path: file.path,
          content: file.content,
          language: file.language
        });
      }
    }
  }));

  const initConnection = () => {
    if (isLabBusy) {
      setTerminalState('waiting');
      setStatusMessage('BUILD/RUN is in progress. The terminal shares one AWS connection with the container — wait for it to finish.');
      return () => {};
    }

    setTerminalState('initializing');
    setStatusMessage('Connecting...');

    if (socketRef.current) {
      socketRef.current.disconnect();
    }
    const socketUrl = getApiOrigin();
    const token = useAuthStore.getState().auth.accessToken || '';
    const socket = io(socketUrl, {
      query: {
        sessionId: session?.sessionId || '',
      },
      auth: { token },
    });
    socketRef.current = socket;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      theme: {
        background: '#0c0c0c',
        foreground: '#cccccc',
        cursor: '#f00',
        selectionBackground: 'rgba(239, 68, 68, 0.3)',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;
    lastSizeRef.current = null;
    term.options.disableStdin = inputDisabledRef.current;

    if (terminalRef.current) {
      term.open(terminalRef.current);
      // Fit after layout (the container may not have its final size during this render).
      requestAnimationFrame(() => fitAndSync());
      if (!inputDisabledRef.current) term.focus();
    }

    term.onData((data) => {
      if (inputDisabledRef.current) return;
      socket.emit('terminal-input', data);
      if (data.includes('\r') || data.includes('\n')) {
        onTerminalCommand?.();
      }
    });

    socket.on('terminal-output', (data) => {
      term.write(data);
      if (typeof data === 'string' && (data.includes("execute command agent isn't running") || data.includes('Terminal exited with code 254'))) {
        setTerminalState('timeout');
        setStatusMessage('Container agent is initializing. Reconnecting in 3s...');
        setTimeout(() => {
          initConnection();
        }, 3000);
      }
    });

    socket.on('terminal-status', (payload) => {
      if (payload.status === 'timeout') {
        setTerminalState('timeout');
      } else if (payload.status === 'ready') {
        setTerminalState('ready');
        setTimeout(() => {
          try { term.focus(); } catch (e) {}
        }, 30);
      } else {
        setTerminalState(payload.status);
      }
      if (payload.message) {
        setStatusMessage(payload.message);
      }
    });

    socket.on('connect', () => {
      // A new shell does not know the size yet: always send it once per connection.
      lastSizeRef.current = { cols: term.cols, rows: term.rows };
      socket.emit('terminal-resize', lastSizeRef.current);
    });

    socket.on('disconnect', () => {
      setTerminalState('error');
      setStatusMessage('Disconnected from Server');
    });

    return () => {
      socket.disconnect();
      term.dispose();
    };
  };

  // Re-fit whenever the terminal's own box changes size: browser resize, a side panel opened or
  // dragged, fullscreen. One fit per animation frame, so a drag does not flood the shell.
  useEffect(() => {
    const el = terminalRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      const onResize = () => fitAndSync();
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitAndSync());
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (xtermRef.current) xtermRef.current.options.disableStdin = inputDisabled;
    if (inputDisabled) xtermRef.current?.blur?.();
  }, [inputDisabled]);

  useEffect(() => {
    const cleanup = initConnection();
    return () => {
      cleanup();
    };
  }, [isLabBusy]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (terminalState === 'initializing' || terminalState === 'polling') {
      timer = setTimeout(() => {
        setTerminalState((prev) => {
          if (prev === 'initializing' || prev === 'polling') {
            setStatusMessage(
              'Could not open a shell in the container. If BUILD/RUN is active, wait for it to finish and click Retry. The lab uses AWS SSM (not a direct browser link to the container).',
            );
            return 'timeout';
          }
          return prev;
        });
      }, 180000);
    }
    return () => clearTimeout(timer);
  }, [terminalState]);

  useEffect(() => {
    if (!isActive) return;
    // The tab just became visible: it has a size again.
    const frame = requestAnimationFrame(() => {
      fitAndSync();
      if (!inputDisabledRef.current) {
        try {
          xtermRef.current?.focus();
        } catch {
          // terminal already disposed
        }
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [isActive]);

  return (
    <div
      className="absolute inset-0 flex-1 flex flex-col bg-[#0c0c0c] overflow-hidden"
      style={{
        opacity: isActive ? 1 : 0,
        visibility: isActive ? 'visible' : 'hidden',
        pointerEvents: isActive ? 'auto' : 'none',
        zIndex: isActive ? 10 : 0
      }}
    >


      {/* Non-blocking error/timeout notification banner */}
      {(terminalState === 'timeout' || terminalState === 'error') && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 bg-[#1e1e1e]/95 backdrop-blur border border-red-500/50 px-4 py-2 rounded-lg shadow-2xl text-xs text-white max-w-lg">
          <Power size={14} className="text-red-500 shrink-0" />
          <span className="font-mono text-[11px] text-slate-300 truncate">{statusMessage}</span>
          <button
            onClick={initConnection}
            className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-[11px] font-bold shadow transition-colors shrink-0"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      )}

      {/* Non-blocking waiting banner */}
      {terminalState === 'waiting' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 bg-[#1e1e1e]/95 backdrop-blur border border-amber-500/50 px-4 py-2 rounded-lg shadow-2xl text-xs text-white max-w-lg">
          <RefreshCw size={14} className="text-amber-400 shrink-0 animate-spin" />
          <span className="font-mono text-[11px] text-slate-300 truncate">{statusMessage}</span>
        </div>
      )}

      {/* The padding sits on xterm's direct parent: FitAddon subtracts it when sizing, so text
          never touches the edges and the last row is never cut off. */}
      <div className="absolute inset-0">
        <div ref={terminalRef} className="h-full w-full box-border pl-3 pr-1 pt-2 pb-1" />
      </div>
    </div>
  );
});

const Terminal = forwardRef(({ session, hideHeader, onStopLab, onBack, onClose, onTerminalCommand, isLabBusy, remainingTime, sessionEnded = false }: any, ref) => {
  const [tabs, setTabs] = useState([
    { id: 'default', name: 'bash' }
  ]);
  const [activeTabId, setActiveTabId] = useState('default');
  const activeInstanceRef = useRef<any>(null);

  useImperativeHandle(ref, () => ({
    runFile: (file: any) => {
      if (activeInstanceRef.current) {
        activeInstanceRef.current.runFile(file);
      }
    }
  }));

  const addNewTab = () => {
    const newId = Date.now().toString();
    setTabs(prev => [...prev, { id: newId, name: `bash (${prev.length + 1})` }]);
    setActiveTabId(newId);
  };

  const closeTab = (e: any, id: string) => {
    e.stopPropagation();
    if (tabs.length === 1) return;
    const newTabs = tabs.filter(t => t.id !== id);
    setTabs(newTabs);
    if (activeTabId === id) {
      setActiveTabId(newTabs[newTabs.length - 1].id);
    }
  };

  return (
    <div className="h-full w-full bg-[#0c0c0c] flex flex-col overflow-hidden relative">
      {!hideHeader && (
        <div className="h-9 bg-[#1e1e1e] flex items-center px-2 border-b border-black/40 shrink-0 overflow-x-auto no-scrollbar z-20 relative">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`flex items-center gap-2 px-3 h-full cursor-pointer transition-all border-r border-black/20 min-w-[120px] max-w-[200px] ${activeTabId === tab.id
                ? 'bg-[#0c0c0c] border-t-2 border-t-red-500 text-slate-200'
                : 'hover:bg-[#2a2d2e] text-slate-500'
                }`}
            >
              <TerminalIcon size={14} className={activeTabId === tab.id ? 'text-emerald-500' : 'text-slate-600'} />
              <span className="text-[11px] font-bold truncate flex-1">{tab.name}</span>
              {tabs.length > 1 && (
                <X
                  size={14}
                  className="hover:bg-white/10 rounded p-0.5 text-slate-500 hover:text-white"
                  onClick={(e) => closeTab(e, tab.id)}
                />
              )}
            </div>
          ))}

          <div
            onClick={addNewTab}
            className="flex items-center gap-1 px-3 h-full cursor-pointer text-slate-500 hover:text-slate-300 hover:bg-[#2a2d2e] transition-all"
          >
            <Plus size={16} />
            <span className="text-[10px] font-bold whitespace-nowrap">New Terminal</span>
          </div>

          <div className="flex-1" />

          {remainingTime && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-red-500/20 border border-red-500/60 text-white font-mono text-xs font-bold shrink-0 mr-3 shadow-sm">
              <Clock size={14} className="text-white shrink-0" />
              <span className="text-white font-bold tracking-wider text-[11px]">TIME REMAINING:</span>
              <span className="text-white font-extrabold tracking-wider bg-red-600 px-2 py-0.5 rounded border border-red-400/50 text-xs">
                {remainingTime}
              </span>
            </div>
          )}

          <div className="flex items-center gap-3 mr-2">
            {onBack && (
              <button
                onClick={onBack}
                className="flex items-center gap-1 text-[9px] font-black h-7 px-4 bg-red-600 text-white shadow-lg shadow-red-600/20 uppercase tracking-widest transition-all shrink-0 rounded"
              >
                <ArrowLeft size={14} />
                Back to Dashboard
              </button>
            )}

            {onStopLab && (
              <button
                onClick={onStopLab}
                className="flex items-center gap-1 text-[9px] font-black h-7 px-4 bg-red-600 text-white shadow-lg shadow-red-600/20 uppercase tracking-widest transition-all shrink-0 rounded"
              >
                <Power size={14} />
                Stop Lab
              </button>
            )}
          </div>
        </div>
      )}

      {/* Terminal Content Area */}
      <div className="flex-1 relative bg-[#0c0c0c] overflow-hidden">
        {tabs.map((tab) => (
          <TerminalInstance
            key={tab.id}
            session={session}
            isActive={activeTabId === tab.id}
            ref={activeTabId === tab.id ? activeInstanceRef : null}
            onTerminalCommand={onTerminalCommand}
            isLabBusy={isLabBusy}
            inputDisabled={sessionEnded}
          />
        ))}
      </div>
    </div>
  );
});

export default Terminal;
