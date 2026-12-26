import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { smartRoomTemplate } from '@/services/templates/smartRoom'
import { useBuildGuideStore } from './buildGuide'
import { useEditorStore } from './editor'
import { useProjectStore } from './project'

const load = (id: string) =>
  useProjectStore().load(smartRoomTemplate.build({ id, now: '2026-01-01T00:00:00.000Z' }))

describe('build guide store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    load('p')
  })

  it('shows the wire of a step in 3D and moves on when it is ticked', () => {
    const guide = useBuildGuideStore()
    const editor = useEditorStore()
    const wires = guide.guide.steps.filter((s) => s.wireId)
    guide.show(wires[0]!)
    expect(editor.selectedWireId).toBe(wires[0]!.wireId)
    guide.toggle(wires[0]!)
    expect(guide.isDone(wires[0]!.id)).toBe(true)
    expect(editor.selectedWireId).toBe(wires[1]!.wireId)
  })

  it('remembers ticks per project, also after a restart', () => {
    const guide = useBuildGuideStore()
    guide.toggle(guide.guide.steps[0]!)
    expect(guide.doneCount).toBe(1)
    load('other')
    expect(guide.doneCount).toBe(0)
    setActivePinia(createPinia())
    load('p')
    expect(useBuildGuideStore().doneCount).toBe(1)
  })

  it('forgets a tick of a wire that is gone', () => {
    const guide = useBuildGuideStore()
    const wire = guide.guide.steps.find((s) => s.wireId)!
    guide.toggle(wire)
    useProjectStore().run('remove_wire', { id: wire.id })
    expect(guide.doneCount).toBe(0)
  })
})
