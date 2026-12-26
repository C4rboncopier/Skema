import { describe, expect, it } from 'vitest'
import { pickAutoWireColor } from '@/services/map/wireColor'
import { projectTemplates } from './index'

describe('template wires', () => {
  it.each(projectTemplates.map((t) => [t.meta.id, t] as const))(
    '%s: every wire has the colour of its signal',
    (_id, template) => {
      const doc = template.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })
      const wrong = doc.wires
        .map((w) => ({
          wire: `${w.from.partInstanceId}.${w.from.pinId} > ${w.to.partInstanceId}.${w.to.pinId}`,
          has: w.color,
          wants: pickAutoWireColor({ ...w, parts: doc.parts, wires: doc.wires }),
        }))
        .filter((w) => w.has !== w.wants)
      expect(wrong).toEqual([])
    },
  )
})
