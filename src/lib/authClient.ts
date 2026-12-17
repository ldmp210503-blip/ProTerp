// Holds the authenticated session Bearer token strictly in JS memory (never localStorage/sessionStorage).
export type UnauthorizedReason = 'replaced' | 'expired';

let activeAuthToken: string | null = null;
let unauthorizedHandler: ((reason: UnauthorizedReason) => void) | null = null;

export function setAuthToken(token: string | null): void {
  activeAuthToken = token;
}

export function getAuthToken(): string | null {
  return activeAuthToken;
}

export function setUnauthorizedHandler(
  handler: ((reason: UnauthorizedReason) => void) | null
): void {
  unauthorizedHandler = handler;
}

export function triggerUnauthorized(reason: UnauthorizedReason = 'expired'): void {
  if (unauthorizedHandler) {
    unauthorizedHandler(reason);
  }
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (activeAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${activeAuthToken}`);
  }
  const response = await fetch(input, {
    ...init,
    headers,
  });
  if (response.status === 401 && activeAuthToken && unauthorizedHandler) {
    let reason: UnauthorizedReason = 'expired';
    try {
      const data = (await response.clone().json()) as { code?: string };
      if (data?.code === 'SESSION_REPLACED') {
        reason = 'replaced';
      }
    } catch {
      // Ignore non-JSON 401 bodies
    }
    unauthorizedHandler(reason);
  }
  return response;
}
