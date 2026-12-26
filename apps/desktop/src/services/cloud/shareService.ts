import type { SkemaSupabase } from '@skema/supabase-client'
import { fromCloudDocument } from '@/services/cloud/cloudDocument'
import { limitMessage, parseCloudDocument } from '@/services/cloud/cloudProjectsService'
import type { ProjectDocument } from '@skema/project-format'

/**
 * Link shown in the Share dialog: the read-only web viewer (steps 4.6 and 8.17), or a link that
 * opens the app when no viewer is hosted (`VITE_SHARE_BASE_URL` is empty).
 * A base ending in `=` (query style, e.g. `.../p/?s=`) gets the slug appended as is;
 * any other base is treated as a folder (`.../p/<slug>`, for hosts with rewrites).
 */
export function shareUrl(slug: string, base?: string): string {
  const configured = base ?? (import.meta.env.VITE_SHARE_BASE_URL as string | undefined)
  if (!configured) return shareDeepLink(slug)
  if (configured.endsWith('=')) return `${configured}${encodeURIComponent(slug)}`
  return `${configured.replace(/\/?$/, '/')}${slug}`
}

export function shareDeepLink(slug: string): string {
  return `skema://open/${slug}`
}

export interface ShareLinkState {
  slug: string
  enabled: boolean
}

async function functionError(error: unknown): Promise<Error> {
  const context = (error as { context?: Response }).context
  if (context && typeof context.json === 'function') {
    try {
      const body = (await context.json()) as { error?: { message?: string } }
      if (body.error?.message) return new Error(body.error.message)
    } catch {
      // fall through
    }
  }
  return error instanceof Error ? error : new Error('The share link could not be made.')
}

/** Creates (or switches back on) the project's share link via the share Edge Function. */
export async function createShareLink(
  client: SkemaSupabase,
  projectId: string,
): Promise<ShareLinkState> {
  const { data, error } = await client.functions.invoke('share', {
    method: 'POST',
    body: { projectId },
  })
  if (error) throw await functionError(error)
  const body = data as { slug: string; enabled: boolean }
  return { slug: body.slug, enabled: body.enabled }
}

export async function getProjectShareLink(
  client: SkemaSupabase,
  projectId: string,
): Promise<ShareLinkState | null> {
  const { data, error } = await client
    .from('share_links')
    .select('slug, revoked_at')
    .eq('project_id', projectId)
    .is('version_id', null)
    .order('created_at')
    .limit(1)
    .maybeSingle()
  if (error || !data) return null
  return { slug: data.slug, enabled: data.revoked_at === null }
}

export async function setShareLinkEnabled(
  client: SkemaSupabase,
  slug: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await client
    .from('share_links')
    .update({ revoked_at: enabled ? null : new Date().toISOString() })
    .eq('slug', slug)
  if (error) throw new Error(limitMessage(error.message) ?? error.message)
}

export interface SharedProject {
  slug: string
  title: string
  ownerName: string
  document: ProjectDocument
}

/** Loads a shared project for skema://open/<slug> (works signed out). */
export async function fetchSharedProject(
  client: SkemaSupabase,
  supabaseUrl: string,
  slug: string,
): Promise<SharedProject> {
  const { data, error } = await client.functions.invoke(`share?slug=${encodeURIComponent(slug)}`, {
    method: 'GET',
  })
  if (error) throw await functionError(error)
  const body = data as {
    slug: string
    title: string
    owner_name: string
    document: unknown
    signed_paths?: Record<string, string>
  }
  const base = supabaseUrl.replace(/\/$/, '')
  const signedUrls = Object.fromEntries(
    Object.entries(body.signed_paths ?? {}).map(([ref, path]) => [ref, `${base}${path}`]),
  )
  const document = parseCloudDocument(await fromCloudDocument(client, body.document, signedUrls))
  return { slug: body.slug, title: body.title, ownerName: body.owner_name, document }
}
