// Monaco keeps one text model per URI for the whole page lifetime (the editor uses
// keepCurrentModel). With the bare file path as URI, the next lab session in this tab (another
// student after a sign-out, or the same student's new session) got the PREVIOUS session's text
// for /workspace/Program.cs: @monaco-editor/react reuses an existing model on mount and only
// applies `value` on later changes. Every model URI is therefore scoped to its lab session.
// Pure (tests/editorModels.test.ts).

export const modelPathFor = (sessionId: string, filePath: string): string =>
  `inmemory://vlab/${encodeURIComponent(sessionId || 'no-session')}/${String(filePath || '').replace(/^\/+/, '')}`;
