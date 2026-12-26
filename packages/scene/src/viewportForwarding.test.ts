import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * `SkemaViewport` hands everything on between the app and `SceneRig`. An event or a prop that is
 * left out there does nothing, without an error: bends dragged in 3D were once drawn, never saved.
 */
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')
const rig = read('./SceneRig.vue')
const viewport = read('./SkemaViewport.vue')

const kebab = (name: string) =>
  name.replace(/[A-Z]|\d+(?=[A-Z]|$)/g, (c) => (/\d/.test(c) ? c : `-${c.toLowerCase()}`))

function names(source: string, open: RegExp, close: string, name: RegExp): string[] {
  const start = source.search(open)
  expect(start).toBeGreaterThan(0)
  const block = source.slice(start, source.indexOf(close, start))
  return [...block.matchAll(name)].map((m) => m[1]!)
}

describe('SkemaViewport hands on', () => {
  const template = viewport.slice(viewport.indexOf('<template>'))

  it('every event of the scene', () => {
    const events = names(rig, /defineEmits<\{/, '\n}>()', /^ {2}(\w+): \[/gm)
    expect(events).toContain('wireBendsCommit')
    const missing = events.filter(
      (e) => !template.includes(`@${kebab(e)}="`) || !template.includes(`emit('${e}'`),
    )
    expect(missing).toEqual([])
  })

  it('every prop of the scene', () => {
    const props = names(rig, /defineProps<\{/, '\n  }>()', /^ {4}(\w+)\??:/gm)
    expect(props).toContain('selectedWireId')
    expect(props.filter((p) => !template.includes(`:${kebab(p)}="`))).toEqual([])
  })
})
