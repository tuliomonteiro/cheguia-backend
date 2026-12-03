import * as tokenStore from "./token-store";
import * as wakeStore from "./wake-store";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// A suspended instance answers from the platform edge, not the API, so these
// statuses carry no JSON body of ours and mean "nothing reached the app yet".
const INFRA_STATUSES = [502, 503, 504];

// Booting takes the better part of a minute on a free instance; these sum to
// roughly that, after which we stop and let the caller surface the failure.
const WAKE_BACKOFF_MS = [3000, 5000, 8000, 13000, 21000];

// The edge may hold a request open while the instance boots instead of
// failing it, so the wait is announced on a timer rather than on an error.
const SLOW_REQUEST_MS = 1500;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Whether a failed attempt can be repeated without risking a duplicate.
 * Only GET/HEAD qualify: a POST that failed at the network layer may still
 * have been applied, and retrying it could post a second chat message.
 */
function isReplayable(options: RequestInit): boolean {
  const method = (options.method ?? "GET").toUpperCase();
  return method === "GET" || method === "HEAD";
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string,
  isRetry = false,
): Promise<T> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (options.headers) {
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const res = await fetchThroughColdStart(path, { ...options, headers });

  // Expired access token on an authenticated call: refresh once and retry.
  // Unauthenticated 401s (e.g. wrong login credentials) fall through.
  if (res.status === 401 && accessToken && !isRetry) {
    const fresh = await refreshSession();
    if (fresh) return request(path, options, fresh, true);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as Record<string, unknown>);
    const message =
      (body.error as string) ??
      (body.detail as string) ??
      Object.values(body).flat().join(" ") ??
      "Request failed";
    throw new ApiError(message || "Request failed", res.status);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

/**
 * Perform the request, absorbing the delay of a suspended instance.
 *
 * Replayable requests are retried across the backoff while the instance
 * boots. Anything else is attempted once and its infrastructure failure is
 * returned to the caller, with the wake flag raised so the UI can explain
 * why it failed and a warm-up started so the retry is likely to succeed.
 */
async function fetchThroughColdStart(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const announce = setTimeout(() => wakeStore.setWaking(true), SLOW_REQUEST_MS);

  try {
    for (let attempt = 0; ; attempt++) {
      const canRetry = isReplayable(init) && attempt < WAKE_BACKOFF_MS.length;

      let res: Response | null = null;
      try {
        res = await fetch(`${API_URL}${path}`, init);
      } catch (err) {
        if (!canRetry) {
          // Nothing reached the API, so there is no response to inspect.
          // Keep the flag up and wake the instance for the next attempt.
          wakeStore.setWaking(true);
          void warmUp();
          throw err;
        }
      }

      if (res && !INFRA_STATUSES.includes(res.status)) {
        // Reached the API: clear the flag the slow-request timer may have set.
        wakeStore.setWaking(false);
        return res;
      }

      if (!canRetry) {
        if (res) {
          wakeStore.setWaking(true);
          void warmUp();
          return res;
        }
        throw new Error(`Request to ${path} failed`);
      }

      await delay(WAKE_BACKOFF_MS[attempt]);
    }
  } finally {
    clearTimeout(announce);
  }
}

let warmUpInFlight: Promise<void> | null = null;

/**
 * Poll the health endpoint until the API answers, holding the wake flag for
 * as long as it takes. Safe to call on every page load: when the instance is
 * already up the first probe returns immediately and nothing is shown.
 * Concurrent callers share one in-flight warm-up.
 */
export function warmUp(): Promise<void> {
  warmUpInFlight ??= doWarmUp().finally(() => {
    warmUpInFlight = null;
  });
  return warmUpInFlight;
}

async function doWarmUp(): Promise<void> {
  const announce = setTimeout(() => wakeStore.setWaking(true), SLOW_REQUEST_MS);

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(`${API_URL}/api/health/`);
        if (res.ok) return;
      } catch {
        // Still booting, or the device is offline — the backoff covers both.
      }
      if (attempt >= WAKE_BACKOFF_MS.length) return;
      await delay(WAKE_BACKOFF_MS[attempt]);
    }
  } finally {
    clearTimeout(announce);
    wakeStore.setWaking(false);
  }
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface User {
  id: string;
  email: string;
  username: string;
  language_preference: string;
  is_premium: boolean;
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  platform: string;
  created_at: string;
  updated_at: string;
  last_message: string | null;
}

export interface MessageFeedback {
  id: string;
  rating: "up" | "down";
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  sources: string[]; // RAG citation URLs, in retrieval order (may repeat)
  feedback: MessageFeedback | null;
  created_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: Message[];
}

export interface RegisterInput {
  email: string;
  username: string;
  password: string;
  password2: string;
  language_preference?: string;
}

export function register(data: RegisterInput): Promise<User> {
  return request("/api/auth/register/", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function login(email: string, password: string): Promise<AuthTokens> {
  return request("/api/auth/token/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

// The backend rotates refresh tokens (ROTATE_REFRESH_TOKENS), so a successful
// refresh returns a new pair; both are persisted before the caller retries.
let refreshInFlight: Promise<string | null> | null = null;

/**
 * Exchange the stored refresh token for a new access token.
 *
 * Returns the new access token, or null when refresh is impossible.
 * Concurrent callers share one in-flight refresh. Tokens are cleared
 * (logging the user out) only when the backend definitively rejects the
 * refresh token — never on transient network failures.
 */
export function refreshSession(): Promise<string | null> {
  refreshInFlight ??= doRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function doRefresh(): Promise<string | null> {
  const tokens = tokenStore.getTokens();
  if (!tokens) return null;

  try {
    const data = await request<{ access: string; refresh?: string }>(
      "/api/auth/token/refresh/",
      { method: "POST", body: JSON.stringify({ refresh: tokens.refresh }) },
    );
    const next = { access: data.access, refresh: data.refresh ?? tokens.refresh };
    tokenStore.setTokens(next);
    return next.access;
  } catch (err) {
    if (err instanceof ApiError && [400, 401, 403].includes(err.status)) {
      tokenStore.setTokens(null);
    }
    return null;
  }
}

export function getMe(accessToken: string): Promise<User> {
  return request("/api/auth/me/", {}, accessToken);
}

export function updateMe(
  accessToken: string,
  data: { username?: string; language_preference?: string },
): Promise<User> {
  return request(
    "/api/auth/me/",
    { method: "PATCH", body: JSON.stringify(data) },
    accessToken,
  );
}

export interface PasswordChangeInput {
  current_password: string;
  new_password: string;
  new_password2: string;
}

export function changePassword(
  accessToken: string,
  data: PasswordChangeInput,
): Promise<void> {
  return request(
    "/api/auth/password/change/",
    { method: "POST", body: JSON.stringify(data) },
    accessToken,
  );
}

export function listSessions(accessToken: string): Promise<ChatSession[]> {
  return request("/api/sessions/", {}, accessToken);
}

export function createSession(accessToken: string): Promise<ChatSession> {
  return request(
    "/api/sessions/",
    { method: "POST", body: JSON.stringify({}) },
    accessToken,
  );
}

export function getSession(
  accessToken: string,
  sessionId: string,
): Promise<ChatSessionDetail> {
  return request(`/api/sessions/${sessionId}/`, {}, accessToken);
}

export function deleteSession(accessToken: string, sessionId: string): Promise<void> {
  return request(
    `/api/sessions/${sessionId}/`,
    { method: "DELETE" },
    accessToken,
  );
}

export function sendMessage(
  accessToken: string,
  sessionId: string,
  content: string,
): Promise<{ user: Message; assistant: Message }> {
  return request(
    `/api/sessions/${sessionId}/messages/`,
    { method: "POST", body: JSON.stringify({ content }) },
    accessToken,
  );
}

export function rateMessage(
  accessToken: string,
  sessionId: string,
  messageId: string,
  rating: "up" | "down",
): Promise<MessageFeedback> {
  return request(
    `/api/sessions/${sessionId}/messages/${messageId}/feedback/`,
    { method: "POST", body: JSON.stringify({ rating }) },
    accessToken,
  );
}
