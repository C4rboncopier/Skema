import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeLdrDividerVoltage } from '../../../packages/parts/src/behaviours/ldr'
import { HELP_TOPICS } from '@/services/helpTopics'
import { templateMetas } from '@/services/templates'
import { SMART_ROOM_ESP32 } from '@/services/templates/firmware'
import app from '../../desktop/package.json'
import page from '../src/data/page.json'
import release from '../src/data/release.json'
import { downloadPart, footPart, type Release } from '../src/fill'
import { MANUAL } from '../src/manualText'
import { ALL_WELL, whatHappens } from '../src/mapSays'
import { DARK_BELOW, lightReading, RoomRule } from '../src/roomRule'
import { standing, stepTowards, wayTo } from '../src/walk'
import projects from '../src/data/projects.json'

const number = (name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(SMART_ROOM_ESP32)![1])

describe('the room', () => {
  it('has the numbers of the Smart room project', () => {
    expect(DARK_BELOW).toBe(number('DARK_BELOW'))
    expect(number('LAMP_HOLD_MS')).toBe(5000)
    for (const lux of [0, 1, 20, 42, 300, 1000]) {
      expect(lightReading(lux)).toBeCloseTo((computeLdrDividerVoltage(lux, 3.3) / 3.3) * 4095, -1)
    }
  })

  it('lights the lamp for someone who moves in the dark, and only for a while', () => {
    const room = new RoomRule()
    const dark = 5
    expect(room.step(0, dark, false)).toMatchObject({ motion: false, lamp: false })
    expect(room.step(100, dark, true)).toMatchObject({ motion: true, lamp: true })
    expect(room.step(2000, dark, false)).toMatchObject({ motion: false, lamp: true })
    expect(room.step(2100, 800, true)).toMatchObject({ dark: false, motion: true, lamp: false })
    expect(room.step(7000, dark, false).lamp).toBe(true)
    expect(room.step(8200, dark, false).lamp).toBe(false)
  })

  it('does what the switch of the dashboard says', () => {
    const room = new RoomRule()
    expect(room.step(0, 800, false, 'on').lamp).toBe(true)
    expect(room.step(100, 5, true, 'off').lamp).toBe(false)
    expect(room.step(200, 5, false, 'auto').lamp).toBe(true)
  })

  it('has a visitor who comes in through the door and goes around the table', () => {
    const person = { x: -3.05, z: 0.55, face: 0 }
    const way = wayTo(person, { x: 1.75, z: 0.4 })
    for (let i = 0; way.length > 0 && i < 1000; i++) {
      const before = { ...person }
      stepTowards(person, way, 1 / 60)
      if (before.x < -2.5 !== person.x < -2.5) expect(Math.abs(person.z - 0.55)).toBeLessThan(0.1)
      expect(Math.hypot(person.x - 0.4, person.z - 0.35)).toBeGreaterThan(0.5)
    }
    expect(person.x).toBeCloseTo(1.75, 1)
    expect(standing({ x: 50, z: 50 })).toEqual({ x: 2.2, z: 1.5 })
  })
})

describe('the live map', () => {
  it('says what the simulation did without each line', () => {
    const says = Object.fromEntries(page.map.lines.map((l) => [l.to + l.from, whatHappens(l)]))
    expect(says['cnc-1uno-1']).toMatch(/No joint moves/)
    expect(says['joint-elbowcnc-1']).toMatch(/^The elbow joint stands still/)
    expect(says['relay-1uno-1']).toMatch(/relay hears nothing/)
    expect(says['relay-1magnet-1']).toMatch(/magnet gets no power/)
    expect(Object.values(says)).not.toContain(ALL_WELL)
  })
})

describe('the download', () => {
  const open: Release = { ...release, open: true }

  it('is of the version of the app', () => {
    expect(release.version).toBe(app.version)
    expect(release.file).toContain(app.version)
    expect(release.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('has no link while it is closed', () => {
    const closed = downloadPart({ ...release, open: false }, 'https://example.test/file.exe')
    expect(closed).not.toContain('href')
    expect(closed).toContain('disabled')
    expect(closed).not.toContain('Your download has started')
  })

  it('tells what to do next once it is open', () => {
    const part = downloadPart(open, 'https://example.test/file.exe')
    expect(part).toContain('href="https://example.test/file.exe"')
    expect(part).toContain(release.sha256)
  })
})

describe('the pages', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('ask no other site for anything', () => {
    for (const path of ['../index.html', '../manual/index.html'])
      expect(read(path)).not.toMatch(/(src|href)="(https?:)?\/\//)
  })

  it('end with the manual, the repository and the maker', () => {
    const foot = footPart(release)
    expect(foot).toContain('href="/manual/"')
    expect(foot).toContain('href="https://github.com/C4rboncopier/skema"')
    expect(foot).toContain('Made by Gimril Lozarita')
    expect(foot).not.toMatch(/GPL|credits/)
  })

  it('show the projects of the app', () => {
    expect(projects.map((p) => p.id).sort()).toEqual(templateMetas.map((t) => t.id).sort())
  })
})

describe('the manual', () => {
  const chapters = MANUAL.flatMap((g) => g.chapters)

  it('has every help page of the app, and every chapter once', () => {
    const ids = chapters.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(expect.arrayContaining(HELP_TOPICS.map((t) => t.id)))
  })

  it('leaves no list empty', () => {
    for (const { blocks } of chapters)
      for (const b of blocks) {
        if (b.kind === 'steps') expect(b.steps.length).toBeGreaterThan(1)
        if (b.kind === 'terms') expect(b.terms.length).toBeGreaterThan(1)
      }
  })
})
