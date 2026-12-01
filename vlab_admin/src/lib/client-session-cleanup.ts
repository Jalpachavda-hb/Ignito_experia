// Everything a signed-in student leaves in this browser tab that the NEXT person to sign in here
// must never see: open lab editor text (Monaco keeps one text model per file path for the life
// of the page), cached queries, the lab session store and lab keys in web storage.
//
// Called on sign-out and whenever a different account signs in. Saved code on the server is
// never touched; this only forgets the client-side copies.
//
// Modules register what they own (the editor its Monaco models, main.tsx the query cache, the
// lab session store its state) instead of this file importing them: no import cycles with the
// auth store, and the editor bundle stays lazy.

type Cleanup = () => void;

const cleanups = new Set<Cleanup>();

/** Register a cleanup to run on sign-out / account switch. Returns an unregister function. */
export const registerLogoutCleanup = (fn: Cleanup): (() => void) => {
  cleanups.add(fn);
  return () => {
    cleanups.delete(fn);
  };
};

/** localStorage keys holding a student's lab code or lab results. */
export const LAB_LOCAL_KEY_PREFIXES = ['vlab_backup_', 'vlab_saved_', 'vlab_files_', 'lastGrade_'];
/** sessionStorage keys remembering the running lab session of this tab ("reconnect"). */
export const LAB_SESSION_KEY_PREFIXES = ['vlab.session.'];

type KeyStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>;

/** Remove every key starting with one of `prefixes`. Returns how many were removed. */
export const removeKeysWithPrefixes = (storage: KeyStorage | null | undefined, prefixes: string[]): number => {
  if (!storage) return 0;
  const doomed: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && prefixes.some((p) => key.startsWith(p))) doomed.push(key);
    }
    doomed.forEach((key) => storage.removeItem(key));
  } catch {
    // Storage unavailable (private mode, blocked site data): nothing persisted there anyway.
  }
  return doomed.length;
};

const safeStorage = (name: 'localStorage' | 'sessionStorage'): KeyStorage | null => {
  try {
    return typeof window !== 'undefined' ? window[name] : null;
  } catch {
    return null;
  }
};

/** Forget all client-side lab state of the previous account. Never throws. */
export const clearClientLabState = (
  storages: { local?: KeyStorage | null; session?: KeyStorage | null } = {},
): void => {
  removeKeysWithPrefixes(storages.local !== undefined ? storages.local : safeStorage('localStorage'), LAB_LOCAL_KEY_PREFIXES);
  removeKeysWithPrefixes(storages.session !== undefined ? storages.session : safeStorage('sessionStorage'), LAB_SESSION_KEY_PREFIXES);
  cleanups.forEach((fn) => {
    try {
      fn();
    } catch {
      // One failing cleanup must not keep the others from running.
    }
  });
};
