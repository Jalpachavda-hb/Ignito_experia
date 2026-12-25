import { useAuthStore } from '@/stores/auth-store';
import { BASE_URL, API_PATHS } from './Api_path';

export { BASE_URL, API_PATHS };

function readStoredToken(key) {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function currentAccessToken() {
  const value = useAuthStore.getState()?.auth?.accessToken || readStoredToken('auth-access-token') || '';
  return String(value).trim().replace(/^Bearer\s+/i, '').replace(/^"|"$/g, '');
}

function currentRefreshToken() {
  const value = useAuthStore.getState()?.auth?.refreshToken || readStoredToken('auth-refresh-token') || '';
  return String(value).trim().replace(/^"|"$/g, '');
}

function currentLmsToken() {
  const value = useAuthStore.getState()?.auth?.lmsToken || readStoredToken('auth-lms-token') || '';
  return String(value).trim().replace(/^Bearer\s+/i, '').replace(/^"|"$/g, '');
}

let refreshInFlight = null;

async function refreshSession(cleanBase) {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const storedRefreshToken = currentRefreshToken();
    const refreshRes = await fetch(`${cleanBase}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(storedRefreshToken ? { 'X-Refresh-Token': storedRefreshToken } : {}),
      },
      body: JSON.stringify(storedRefreshToken ? { refreshToken: storedRefreshToken } : {}),
    });

    if (!refreshRes.ok) return null;
    const refreshData = await refreshRes.json();
    const newToken = refreshData.accessToken;
    if (!newToken) return null;

    const authApi = useAuthStore.getState().auth;
    authApi.setAccessToken(newToken);
    if (refreshData.refreshToken) {
      authApi.setRefreshToken?.(refreshData.refreshToken);
    }
    if (refreshData.user) {
      authApi.setUser({
        ...refreshData.user,
        userId: refreshData.user.id || refreshData.user.userId,
        fullName: refreshData.user.fullName || refreshData.user.name,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });
    }
    return newToken;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function executeRequest(path, options = {}) {
  const { headers = {}, auth = true, method = 'GET', body, params, signal, baseUrl } = options;

  // Retrieve auth token and tenant directly from Zustand auth store
  const authState = useAuthStore.getState()?.auth;
  const token = auth ? currentAccessToken() : null;
  const lmsToken = currentLmsToken();

  // Construct full URL using provided baseUrl or default BASE_URL from Api_path.js
  const activeBaseUrl = baseUrl || BASE_URL;
  const cleanBase = activeBaseUrl.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let fullUrl = `${cleanBase}${cleanPath}`;

  if (params && Object.keys(params).length > 0) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        searchParams.append(key, String(val));
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      fullUrl += (fullUrl.includes('?') ? '&' : '?') + queryString;
    }
  }

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const reqHeaders = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(lmsToken ? { 'X-Lms-Token': lmsToken } : {}),
    ...headers,
  };

  const fetchOptions = {
    method,
    headers: reqHeaders,
    credentials: 'include',
    ...(body ? { body: isFormData ? body : (typeof body === 'string' ? body : JSON.stringify(body)) } : {}),
    ...(signal ? { signal } : {}),
  };

  try {
    const response = await fetch(fullUrl, fetchOptions);

    // Auto Refresh token on 401 Unauthorized for authenticated routes
    if (response.status === 401 && auth && !path.includes('/auth/refresh') && !path.includes('/auth/login')) {
      try {
        const newToken = await refreshSession(cleanBase);
        if (newToken) {
          reqHeaders.Authorization = `Bearer ${newToken}`;
          const latestLmsToken = currentLmsToken();
          if (latestLmsToken) reqHeaders['X-Lms-Token'] = latestLmsToken;
          const retryResponse = await fetch(fullUrl, { ...fetchOptions, headers: reqHeaders });
          return await parseResponse(retryResponse);
        }
      } catch (refreshErr) {
        console.warn("Auto-refresh background attempt warning:", refreshErr);
        if (path.includes('/auth/me')) {
          useAuthStore.getState().auth.reset();
          if (typeof window !== 'undefined') {
            window.location.href = '/sign-in';
          }
        }
        throw refreshErr;
      }
    }

    return await parseResponse(response);
  } catch (err) {
    throw err;
  }
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message = typeof payload === 'object' && payload?.message
      ? payload.message
      : `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

// GET API Handlers
export const fetchLabs = async (params) => {
  return executeRequest(API_PATHS.LABS.GET_LABS, { params, auth: true });
};

export const fetchCategories = async (params) => {
  return executeRequest(API_PATHS.CATEGORIES.LIST, { params, auth: true });
};

export const fetchCategoryCounts = async (params) => {
  return executeRequest(API_PATHS.CATEGORIES.COUNTS, { params, auth: true });
};

export const fetchLabsByCategory = async (categoryId, params) => {
  return executeRequest(API_PATHS.CATEGORIES.LABS(categoryId), { params, auth: true });
};

export const fetchSubLabs = async () => {
  return executeRequest(API_PATHS.LABS.GET_SUB_LABS, { auth: true });
};

export const fetchLabDetails = async (labId) => {
  return executeRequest(API_PATHS.LABS.GET_LAB_DETAILS(labId), { auth: true });
};

/** Owner-managed lab details (short description, Markdown content, supporting files). */
export const fetchOwnerLabDetails = async (labId) => {
  return executeRequest(`/labs/${encodeURIComponent(labId)}/details`, { auth: true });
};

/**
 * One supporting lab file as a Blob (authenticated; files are never public URLs).
 * Not through executeRequest: that parses non-JSON bodies as text, which corrupts PDFs.
 */
export const fetchLabDetailFileBlob = async (labId, fileId, { inline = false } = {}) => {
  const cleanBase = BASE_URL.replace(/\/+$/, '');
  const url = `${cleanBase}/labs/${encodeURIComponent(labId)}/details/files/${encodeURIComponent(fileId)}${inline ? '?inline=1' : ''}`;
  const send = (token) =>
    fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(currentLmsToken() ? { 'X-Lms-Token': currentLmsToken() } : {}),
      },
    });
  let response = await send(currentAccessToken());
  if (response.status === 401) {
    const newToken = await refreshSession(cleanBase).catch(() => null);
    if (newToken) response = await send(newToken);
  }
  if (!response.ok) {
    let message = `Could not download the file (status ${response.status})`;
    try {
      const payload = await response.json();
      if (payload?.message) message = payload.message;
    } catch {
      /* not JSON */
    }
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }
  return response.blob();
};

export const fetchLabSessionStatus = async (sessionId) => {
  return executeRequest(API_PATHS.LAB_SESSIONS.GET_SESSION_STATUS(sessionId), { auth: true });
};

export const fetchJupyterHealth = async (sessionId) => {
  return executeRequest(API_PATHS.LAB_SESSIONS.GET_JUPYTER_HEALTH(sessionId), { auth: true });
};

export const fetchUserActiveSession = async (userId, labId) => {
  const t = Date.now();
  const encoded = encodeURIComponent(userId);
  const path = API_PATHS.LAB_SESSIONS.GET_USER_ACTIVE_SESSION(encoded);
  return executeRequest(path, {
    params: { ...(labId ? { labId } : {}), t },
    auth: true,
  });
};

// One file-list request per session at a time: concurrent callers (initial load, refresh,
// polling) share it instead of stacking cache-busted requests on a slow runtime.
const filesInFlight = new Map();
const FILES_REQUEST_TIMEOUT_MS = 30000;

/** University-assigned ∪ purchased labs for the signed-in student (backend decides access). */
export const fetchStudentLabAccess = async (refresh = false) => {
  return executeRequest(API_PATHS.TOKENS.STUDENT_LAB_ACCESS, {
    params: refresh ? { refresh: '1' } : undefined,
    auth: true,
  });
};

// options.refresh: ask the backend to re-list the lab container (Refresh button, after a run);
// otherwise the backend serves its cached workspace tree.
export const fetchFiles = async (sessionId, forceFresh = true, options = {}) => {
  const refresh = Boolean(options && options.refresh);
  // shared: false = never join a request that started earlier. Used right after a create /
  // upload / save: a list requested before that write would not contain it.
  const shared = !(options && options.shared === false);
  const key = `${String(sessionId || '')}:${refresh ? 'r' : ''}`;
  const running = filesInFlight.get(key);
  if (running && shared) return running;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), FILES_REQUEST_TIMEOUT_MS) : null;
  const params = {
    ...(forceFresh ? { t: Date.now() } : {}),
    ...(refresh ? { refresh: '1' } : {}),
  };
  const request = executeRequest(API_PATHS.IDE.GET_FILES, {
    params: Object.keys(params).length ? params : undefined,
    headers: {
      'x-session-id': sessionId,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
    },
    auth: true,
    ...(controller ? { signal: controller.signal } : {}),
  })
    .catch((err) => {
      if (err?.name === 'AbortError') {
        const timeoutErr = new Error('Loading files timed out. Retrying...');
        timeoutErr.status = 504;
        timeoutErr.retryable = true;
        throw timeoutErr;
      }
      if (err?.status === 503 || err?.status === 502) err.retryable = true;
      throw err;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      if (filesInFlight.get(key) === request) filesInFlight.delete(key);
    });
  filesInFlight.set(key, request);
  return request;
};

export const fetchFileContent = async (path, sessionId, forceFresh = true) => {
  return executeRequest(API_PATHS.IDE.GET_FILE_CONTENT, {
    params: { path, ...(forceFresh ? { fresh: '1', t: Date.now() } : {}) },
    headers: {
      'x-session-id': sessionId,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
    },
    auth: true,
  });
};

// Status/result of one run (long runs answer 202 RUNNING first and are polled here).
export const fetchRunStatus = async (runId) => {
  return executeRequest(`/runs/${encodeURIComponent(runId)}`, { auth: true });
};

export const fetchAndroidBuildStatus = async (sessionId, offset) => {
  return executeRequest(API_PATHS.IDE.GET_ANDROID_BUILD_STATUS, {
    params: { sessionId, offset },
    headers: { 'x-session-id': sessionId },
    auth: true,
  });
};

export const fetchAuthMe = async () => {
  return executeRequest(API_PATHS.AUTH.ME, { auth: true });
};

export const fetchTenantResolve = async (domain, slug) => {
  return executeRequest(API_PATHS.TENANT.RESOLVE, {
    headers: domain ? { 'X-Tenant-Domain': domain } : {},
    params: slug ? { slug } : undefined,
    auth: false,
  });
};

export const fetchUsers = async (params) => {
  return executeRequest(API_PATHS.ADMIN.USERS, { params, auth: true });
};

export const fetchUserById = async (userId) => {
  return executeRequest(API_PATHS.ADMIN.USER_BY_ID(userId), { auth: true });
};

export const fetchStudentPrograms = async () => {
  return executeRequest('/student/programs', { auth: true });
};

export const fetchStudentSemesterCourses = async (programId, semesterId) => {
  return executeRequest(`/student/programs/${programId}/semesters/${semesterId}/courses`, { auth: true });
};

export const fetchRuntimeTypes = async () => {
  return executeRequest(API_PATHS.ADMIN.RUNTIME_TYPES, { auth: true });
};

export const fetchAdminLabs = async (params) => {
  return executeRequest(API_PATHS.ADMIN.ADMIN_LABS, { params, auth: true });
};

export const fetchAdminLabById = async (labId) => {
  return executeRequest(API_PATHS.ADMIN.ADMIN_LAB_BY_ID(labId), { auth: true });
};

export const fetchAdminAuditLogs = async (params) => {
  return executeRequest(API_PATHS.ADMIN.AUDIT, { params, auth: true });
};

export const fetchAdminAuditStatistics = async () => {
  return executeRequest(API_PATHS.ADMIN.AUDIT_STATISTICS, { auth: true });
};
