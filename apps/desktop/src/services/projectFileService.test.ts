import { describe, expect, it } from 'vitest'
import { createEmptyProject } from '@skema/project-format'
import { createMockPlatform } from '@skema/ui'
import {
  buildDefaultSavePath,
  clearRecentFiles,
  clearRecoveryBackup,
  ensureProjectExtension,
  extractFileName,
  extractFolderPath,
  formatWindowTitle,
  loadRecentFiles,
  loadRecoveryBackup,
  MAX_RECENT_FILES,
  parseProjectFileText,
  readProjectFile,
  recordRecentFile,
  removeRecentFile,
  sanitizeFileName,
  saveRecoveryBackup,
  writeProjectFile,
} from './projectFileService'

const NOW = '2026-12-15T12:00:00.000Z'

describe('projectFileService path & formatting helpers', () => {
  it('extracts file names and folders across Windows and Unix paths', () => {
    expect(extractFileName('C:\\Users\\Sam\\Documents\\Skema\\Smart Room.skema')).toBe(
      'Smart Room.skema',
    )
    expect(extractFolderPath('C:\\Users\\Sam\\Documents\\Skema\\Smart Room.skema')).toBe(
      'C:\\Users\\Sam\\Documents\\Skema',
    )
    expect(extractFileName('/home/sam/Documents/Skema/demo.skema')).toBe('demo.skema')
    expect(extractFolderPath('/home/sam/Documents/Skema/demo.skema')).toBe(
      '/home/sam/Documents/Skema',
    )
  })

  it('sanitizes project names and builds default save paths', () => {
    expect(sanitizeFileName('Smart: Room / v1?')).toBe('Smart Room v1')
    expect(sanitizeFileName('   ...  ')).toBe('Untitled')
    expect(ensureProjectExtension('C:\\Projects\\blink')).toBe('C:\\Projects\\blink.skema')
    expect(ensureProjectExtension('a/b.json')).toBe('a/b.json.skema')
    expect(buildDefaultSavePath(null, 'Lab')).toBe('Lab.skema')
    expect(ensureProjectExtension('C:\\Projects\\blink.SKEMA')).toBe('C:\\Projects\\blink.SKEMA')
    expect(buildDefaultSavePath('C:\\Users\\Sam\\Documents\\Skema', 'Smart Room')).toBe(
      'C:\\Users\\Sam\\Documents\\Skema\\Smart Room.skema',
    )
    expect(buildDefaultSavePath('/Users/sam/Documents/Skema', 'Smart Room')).toBe(
      '/Users/sam/Documents/Skema/Smart Room.skema',
    )
  })

  it('formats window titles with a dot when dirty', () => {
    expect(formatWindowTitle('Smart Room', false)).toBe('Smart Room — Skema')
    expect(formatWindowTitle('Smart Room', true)).toBe('• Smart Room — Skema')
  })
})

describe('projectFileService save/open round-trip and error messages', () => {
  it('writes and reads back a .skema project cleanly', async () => {
    const platform = createMockPlatform()
    const doc = createEmptyProject({ id: 'proj-1', name: 'Greenhouse', now: NOW })
    doc.parts.push({
      id: 'part-1',
      partId: 'uno',
      name: 'Uno 1',
      transform: { position: [0.02, 0, 0.01], rotation: [0, 0, 0, 1], scale: 1 },
      properties: {},
      pinLabels: {},
    })

    const path = 'C:\\Users\\Sam\\Documents\\Skema\\Greenhouse.skema'
    await writeProjectFile(platform, path, doc, '2026-12-15T12:30:00.000Z')

    const opened = await readProjectFile(platform, path)
    expect(opened.ok).toBe(true)
    if (opened.ok) {
      expect(opened.project.id).toBe('proj-1')
      expect(opened.project.name).toBe('Greenhouse')
      expect(opened.project.parts).toHaveLength(1)
      expect(opened.project.parts[0]?.name).toBe('Uno 1')
      expect(opened.project.updatedAt).toBe('2026-12-15T12:30:00.000Z')
    }
  })

  it('returns plain-words messages for damaged and newer-version .skema files', () => {
    const damagedJson = parseProjectFileText('{not valid json')
    expect(damagedJson.ok).toBe(false)
    if (!damagedJson.ok) {
      expect(damagedJson.error.kind).toBe('damaged')
      expect(damagedJson.error.message).toBe("This file is damaged and can't be opened.")
    }

    const damagedSchema = parseProjectFileText(JSON.stringify({ schemaVersion: 1, id: 'only-id' }))
    expect(damagedSchema.ok).toBe(false)
    if (!damagedSchema.ok) {
      expect(damagedSchema.error.kind).toBe('damaged')
      expect(damagedSchema.error.message).toBe("This file is damaged and can't be opened.")
    }

    const newerVersion = parseProjectFileText(
      JSON.stringify({
        ...createEmptyProject({ id: 'p-new', name: 'Future', now: NOW }),
        schemaVersion: 99,
      }),
    )
    expect(newerVersion.ok).toBe(false)
    if (!newerVersion.ok) {
      expect(newerVersion.error.kind).toBe('newer-version')
      expect(newerVersion.error.message).toBe(
        'This project was made with a newer version of Skema.',
      )
    }
  })
})

describe('projectFileService recent files list', () => {
  it('caps recent files at 10, deduplicates, and flags missing files', async () => {
    const existingFiles: Record<string, string> = {}
    for (let i = 1; i <= 12; i++) {
      // Leave project-11 missing on disk to verify missing detection.
      if (i !== 11) {
        existingFiles[`C:\\Projects\\project-${i}.skema`] = '{}'
      }
    }
    const platform = createMockPlatform({ os: 'windows', initialFiles: existingFiles })

    for (let i = 1; i <= 12; i++) {
      await recordRecentFile(platform, `C:\\Projects\\project-${i}.skema`, NOW)
    }
    // Re-opening an older entry moves it to the top without duplicating.
    await recordRecentFile(platform, 'c:\\projects\\project-5.skema', NOW)

    const loaded = await loadRecentFiles(platform)
    expect(loaded).toHaveLength(MAX_RECENT_FILES)
    expect(loaded[0]?.name).toBe('project-5.skema')
    expect(loaded[1]?.name).toBe('project-12.skema')
    expect(loaded.find((item) => item.name === 'project-11.skema')?.missing).toBe(true)
    expect(loaded.find((item) => item.name === 'project-12.skema')?.missing).toBe(false)

    const afterRemove = await removeRecentFile(platform, 'C:\\Projects\\project-11.skema')
    expect(afterRemove.some((item) => item.name === 'project-11.skema')).toBe(false)

    const afterClear = await clearRecentFiles(platform)
    expect(afterClear).toEqual([])
  })
})

describe('projectFileService crash recovery backup', () => {
  it('saves, loads, and clears recovery backups and ignores corrupt data', async () => {
    const platform = createMockPlatform()
    expect(await loadRecoveryBackup(platform)).toBeNull()

    const doc = createEmptyProject({ id: 'rec-1', name: 'Crash Test', now: NOW })
    await saveRecoveryBackup(platform, doc, 'C:\\Projects\\crash.skema', NOW)

    const loaded = await loadRecoveryBackup(platform)
    expect(loaded).not.toBeNull()
    expect(loaded?.savedAt).toBe(NOW)
    expect(loaded?.sourcePath).toBe('C:\\Projects\\crash.skema')
    expect(loaded?.project.name).toBe('Crash Test')

    await clearRecoveryBackup(platform)
    expect(await loadRecoveryBackup(platform)).toBeNull()

    await platform.writeAppDataTextFile('recovery/autosave.json', '{corrupt')
    expect(await loadRecoveryBackup(platform)).toBeNull()
  })
})
