import type { Platform } from '@skema/ui'
import type { SkemaSupabase } from '@skema/supabase-client'

export const AUTH_CALLBACK_URL = 'skema://auth-callback'

export type OAuthProviderId = 'github' | 'google'

export type DeepLink =
  | { kind: 'auth-callback'; code: string | null; error: string | null }
  | { kind: 'open'; slug: string }
  | { kind: 'market'; id: string }

const SLUG_RE = /^[A-Za-z0-9]{10,32}$/
const LISTING_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/**
 * Parses `skema://auth-callback?code=...`, `skema://open/<slug>` and `skema://market/<listing id>`;
 * anything else is null.
 */
export function parseDeepLink(raw: string): DeepLink | null {
  const url = raw.trim()
  const lower = url.toLowerCase()
  if (lower.startsWith('skema://auth-callback')) {
    const rest = url.slice('skema://auth-callback'.length)
    const params = new URLSearchParams()
    // The code may arrive in the query (?code=) or, for errors, in the fragment (#error=).
    for (const part of rest.split(/[?#]/).slice(1)) {
      new URLSearchParams(part).forEach((value, key) => params.set(key, value))
    }
    const error = params.get('error_description') || params.get('error')
    return { kind: 'auth-callback', code: params.get('code'), error: error || null }
  }
  if (lower.startsWith('skema://open/')) {
    const slug = url.slice('skema://open/'.length).split(/[/?#]/)[0]?.trim()
    if (slug && SLUG_RE.test(slug)) return { kind: 'open', slug }
  }
  if (lower.startsWith('skema://market/')) {
    const id = url.slice('skema://market/'.length).split(/[/?#]/)[0]
    if (id && LISTING_RE.test(id)) return { kind: 'market', id }
  }
  return null
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

/** Sends the magic link. The link opens `skema://auth-callback?code=...` (PKCE). */
export async function sendMagicLink(client: SkemaSupabase, email: string): Promise<void> {
  const { error } = await client.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: AUTH_CALLBACK_URL, shouldCreateUser: true },
  })
  if (error) throw error
}

/** Starts GitHub / Google sign-in in the system browser (PKCE; never inside the app webview). */
export async function startOAuthSignIn(
  client: SkemaSupabase,
  platform: Platform,
  provider: OAuthProviderId,
): Promise<void> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider,
    options: { redirectTo: AUTH_CALLBACK_URL, skipBrowserRedirect: true },
  })
  if (error) throw error
  if (!data.url) throw new Error('Sign-in could not start.')
  await platform.openExternalUrl(data.url)
}

export async function completeSignIn(client: SkemaSupabase, code: string): Promise<void> {
  const { error } = await client.auth.exchangeCodeForSession(code)
  if (error) throw error
}

export function friendlyAuthError(message: string): string {
  if (/rate limit|too many/i.test(message)) {
    return 'Too many sign-in emails. Wait a minute and try again.'
  }
  if (/code verifier|both auth code and code verifier/i.test(message)) {
    return 'This sign-in link was started on another PC or has already been used. Start again here.'
  }
  if (/expired|invalid/i.test(message)) return 'This sign-in link has expired. Send a new one.'
  if (/provider is not enabled|Unsupported provider/i.test(message)) {
    return 'This sign-in option is not set up yet. Use the email link for now.'
  }
  return message
}
