import { describe, expect, it } from 'vitest'
import { shareUrl } from './shareService'

describe('shareUrl', () => {
  it('appends the slug to a query-style base (a host without rewrites)', () => {
    expect(shareUrl('Ab3dEf7hJk9m', 'https://example.org/p/?s=')).toBe(
      'https://example.org/p/?s=Ab3dEf7hJk9m',
    )
  })

  it('treats any other base as a folder', () => {
    expect(shareUrl('Ab3dEf7hJk9m', 'http://127.0.0.1:4321/p')).toBe(
      'http://127.0.0.1:4321/p/Ab3dEf7hJk9m',
    )
    expect(shareUrl('Ab3dEf7hJk9m', 'https://example.org/p/')).toBe(
      'https://example.org/p/Ab3dEf7hJk9m',
    )
  })

  it('opens the app when no web viewer is hosted', () => {
    expect(shareUrl('Ab3dEf7hJk9m', '')).toBe('skema://open/Ab3dEf7hJk9m')
  })
})
