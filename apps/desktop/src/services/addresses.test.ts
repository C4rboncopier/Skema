import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const repo = resolve(__dirname, '../../../..')
const read = (file: string) => readFileSync(resolve(repo, file), 'utf8')

describe('release addresses', () => {
  it('the updater reads our own releases', () => {
    const config = JSON.parse(read('apps/desktop/src-tauri/tauri.release.conf.json'))
    expect(config.plugins.updater.endpoints).toEqual([
      'https://github.com/C4rboncopier/skema/releases/latest/download/latest.json',
    ])
  })
})

describe('credit and contributor setup', () => {
  it('says where Skema comes from and since when it was changed, as the licence asks', () => {
    const notice = read('NOTICE.md')
    expect(notice).toMatch(/modified version of \[[^\]]+\]\(https:[^)]+\), copyright 2026/)
    expect(notice).toContain('since December 2026')
  })

  it('the Docker image has the workflow file these tests read', () => {
    expect(read('.dockerignore').split(/\r?\n/)).not.toContain('.github')
  })
})

describe('marketplace switch', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  async function marketOn(site: string): Promise<boolean> {
    vi.stubEnv('VITE_MARKETPLACE', '1')
    vi.stubEnv('VITE_SITE_URL', site)
    vi.resetModules()
    return (await import('./market/config')).MARKET_ON
  }

  it('stays off until Skema has a website', async () => {
    expect(await marketOn('')).toBe(false)
    expect(await marketOn('https://skema.example')).toBe(true)
  })
})
