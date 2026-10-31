/** Cross-tab session token. Key stays `twinkle.token`; storage is localStorage (was sessionStorage). */
export const TOKEN_KEY = 'twinkle.token'

export function getToken(): string | null {
  try {
    const current = localStorage.getItem(TOKEN_KEY)
    if (current) return current
    const legacy = sessionStorage.getItem(TOKEN_KEY)
    if (!legacy) return null
    localStorage.setItem(TOKEN_KEY, legacy)
    sessionStorage.removeItem(TOKEN_KEY)
    return legacy
  } catch {
    return null
  }
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
  try {
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    /* ignore */
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    /* ignore */
  }
}

/** Other-tab logout / 401 cleared the shared token. */
export function isTokenClearedEvent(event: StorageEvent): boolean {
  return event.key === TOKEN_KEY && event.newValue === null
}
