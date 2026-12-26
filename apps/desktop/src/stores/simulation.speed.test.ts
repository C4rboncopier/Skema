import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPlatform } from '@skema/ui'

const engine = vi.hoisted(() => ({ run: vi.fn(async () => {}), setSpeed: vi.fn(async () => {}) }))
vi.mock('@/sim/simEngine', async (original) => {
  const real = await original<typeof import('@/sim/simEngine')>()
  return {
    ...real,
    createSimEngine: (options: Parameters<typeof real.createSimEngine>[0]) =>
      Object.assign(real.createSimEngine({ ...options, inProcess: true }), engine),
  }
})

import { useSimulationStore } from './simulation'

describe('simulation speed', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('a new speed reaches the running simulation at once', async () => {
    const sim = useSimulationStore()
    expect(await sim.startOrResume(createMockPlatform())).toBe(true)
    expect(engine.run).toHaveBeenLastCalledWith(1)
    sim.setSpeed(4)
    expect(sim.speed).toBe(4)
    expect(engine.setSpeed).toHaveBeenLastCalledWith(4)
  })
})
