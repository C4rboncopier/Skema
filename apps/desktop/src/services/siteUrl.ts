/** Skema's website (marketplace), without a slash at the end. Empty while there is none. */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) ?? '').replace(
  /\/$/,
  '',
)
