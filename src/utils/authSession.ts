const SESSION_TOKEN_KEY = "fm_session_token";
let inMemoryToken: string | null = null;

export function getSessionToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  try {
    const stored = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (stored) {
      inMemoryToken = stored;
      return stored;
    }
  } catch {}
  return null;
}

export function setSessionToken(token: string | null | undefined) {
  const clean = token && token.trim() ? token.trim() : null;
  inMemoryToken = clean;
  try {
    if (clean) {
      sessionStorage.setItem(SESSION_TOKEN_KEY, clean);
    } else {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {}
}

export function clearSessionToken() {
  setSessionToken(null);
}

function isSameOriginApiRequest(input: RequestInfo | URL): boolean {
  try {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.href
        : input.url;
    if (rawUrl.startsWith("/api/") || rawUrl.startsWith("api/")) return true;
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.origin === window.location.origin && parsed.pathname.includes("/api/");
  } catch {
    return false;
  }
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const nativeFetch = window.fetch.bind(window);
  if (!isSameOriginApiRequest(input)) {
    return nativeFetch(input, init);
  }

  const token = getSessionToken();
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const nextInit: RequestInit = {
    ...init,
    credentials: init?.credentials ?? "same-origin",
    headers,
  };

  const res = await nativeFetch(input, nextInit);

  if (res.status === 401 && token) {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.href
        : input.url;
    const isPublicAuth =
      rawUrl.includes("/api/settings/verify-password") ||
      rawUrl.includes("/api/settings/setup-password") ||
      rawUrl.includes("/api/settings/auth-status");
    if (!isPublicAuth) {
      clearSessionToken();
      window.dispatchEvent(new CustomEvent("auth-expired"));
    }
  }

  return res;
}
