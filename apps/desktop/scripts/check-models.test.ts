// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { findPlaceholders } from './check-models.mjs'

it('finds 3D models and pictures that Git LFS has not downloaded', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skema-models-'))
  mkdirSync(join(dir, 'boards', 'uno'), { recursive: true })
  const pointer = 'version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 9\n'
  writeFileSync(join(dir, 'boards', 'uno', 'model.glb'), pointer)
  writeFileSync(join(dir, 'boards', 'uno', 'thumbnail.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  writeFileSync(join(dir, 'notes.txt'), pointer)
  expect(findPlaceholders(dir)).toEqual([join(dir, 'boards', 'uno', 'model.glb')])
})
