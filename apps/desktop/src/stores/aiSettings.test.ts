import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMockPlatform, type AiModelInfo, type AiStreamMessage } from '@skema/ui'
import { serviceOf, usableModels } from '@/services/ai/services'
import { createTauriProvider } from '@/services/ai/tauriProvider'
import type { ModelRequest, StreamEvent } from '@/types/assistant'
import { useAiSettingsStore } from './aiSettings'

const model = (id: string, tools?: boolean): AiModelInfo => ({ id, displayName: id, tools })

function setup(models: AiModelInfo[] | Error = []) {
  setActivePinia(createPinia())
  const platform = createMockPlatform()
  const list = vi.fn(async () => {
    if (models instanceof Error) throw models
    return models
  })
  platform.aiListModels = list
  return { platform, list, ai: useAiSettingsStore() }
}

describe('AI settings', () => {
  beforeEach(() => localStorage.clear())

  it('is ready with Ollama as soon as a model that can use tools is there', async () => {
    const { ai, platform, list } = setup([model('tiny:1b', false), model('qwen3:8b', true)])
    expect(ai.ready).toBe(false)
    await ai.setService(platform, 'ollama')
    expect(list).toHaveBeenCalledWith({ service: 'ollama', url: 'http://127.0.0.1:11434' })
    expect(ai.model).toBe('qwen3:8b')
    expect(ai.ready).toBe(true)
  })

  it('says how to get a model when Ollama has none, and why when it is not there', async () => {
    const empty = setup([model('tiny:1b', false)])
    await empty.ai.setService(empty.platform, 'ollama')
    expect(empty.ai.ready).toBe(false)
    expect(empty.ai.check).toMatchObject({ state: 'error', text: expect.stringMatching('pull') })

    const off = setup(new Error('Could not reach Ollama'))
    await off.ai.setService(off.platform, 'ollama')
    expect(off.ai.check).toEqual({ state: 'error', text: 'Could not reach Ollama' })
  })

  it('keeps a key and a model per service, and remembers the choice', async () => {
    const { ai, platform } = setup([model('gpt-a'), model('gpt-b'), model('text-embedding-3')])
    await ai.setService(platform, 'openai')
    expect(ai.ready).toBe(false)
    await ai.saveKey(platform, 'sk-1')
    // Two chat models: the person chooses.
    expect(ai.models.map((m) => m.id)).toEqual(['gpt-a', 'gpt-b'])
    expect(ai.model).toBe('')
    ai.setModel('gpt-b')
    expect(ai.ready).toBe(true)

    await ai.setService(platform, 'groq')
    expect(ai.hasKey).toBe(false)
    expect(ai.ready).toBe(false)

    await ai.setService(platform, 'openai')
    setActivePinia(createPinia())
    const again = useAiSettingsStore()
    await again.refresh(platform)
    expect([again.serviceId, again.model, again.ready]).toEqual(['openai', 'gpt-b', true])
    expect(JSON.stringify({ ...localStorage })).not.toContain('sk-1')
  })

  it('ignores a slow answer from a service that is no longer chosen', async () => {
    const { ai, platform } = setup()
    let answer: (list: AiModelInfo[]) => void = () => {}
    platform.aiListModels = () => new Promise((resolve) => (answer = resolve))
    const slow = ai.setService(platform, 'ollama')
    await vi.waitFor(() => expect(ai.check.state).toBe('checking'))
    await ai.setService(platform, 'gemini')
    answer([model('qwen3:8b', true)])
    await slow
    expect(ai.models).toEqual([])
    expect(ai.check.state).toBe('idle')
  })

  it('sends an address only for a server of one’s own', async () => {
    const { ai, platform } = setup([model('m')])
    expect(ai.target).toEqual({ service: 'anthropic' })
    await ai.setService(platform, 'custom')
    await ai.setAddress(platform, ' http://localhost:8080/v1 ')
    expect(ai.target).toEqual({ service: 'custom', url: 'http://localhost:8080/v1' })
    expect(ai.ready).toBe(true)
    await ai.setAddress(platform, '')
    expect(ai.address).toBe('http://127.0.0.1:1234/v1')
  })

  it('leaves out models that do not chat', () => {
    const names = ['whisper-1', 'gpt-5', 'dall-e-3', 'text-embedding-3', 'gpt-realtime']
    const list = usableModels(
      serviceOf('openai'),
      names.map((n) => model(n)),
    )
    expect(list.map((m) => m.id)).toEqual(['gpt-5'])
  })
})

describe('streaming through the native side', () => {
  const request: ModelRequest = {
    model: 'm',
    max_tokens: 1,
    system: '',
    tools: [],
    messages: [{ role: 'user', content: 'Hi' }],
  }

  function run(service: string, script: (id: string) => AiStreamMessage[]) {
    const platform = createMockPlatform()
    let send: (message: AiStreamMessage) => void = () => {}
    platform.onAiStream = async (handler) => {
      send = handler
      return () => {}
    }
    platform.aiCancel = vi.fn(async () => {})
    platform.aiStreamMessage = vi.fn(async (id) => script(id).forEach((m) => send(m)))
    const events: StreamEvent[] = []
    const done = createTauriProvider(platform, serviceOf(service), { service }).stream(
      request,
      (e) => events.push(e),
    )
    return { platform, events, done }
  }

  it('translates for a chat service and passes Claude through', async () => {
    const chat = run('groq', (requestId) => [
      {
        requestId,
        kind: 'event',
        data: { choices: [{ delta: { content: 'Hi' }, finish_reason: 'stop' }] },
      },
      { requestId, kind: 'done', data: null },
    ])
    await chat.done
    expect(chat.events.at(-1)).toEqual({
      type: 'message_delta',
      delta: { stop_reason: 'end_turn' },
    })
    expect(chat.platform.aiStreamMessage).toHaveBeenCalledWith(
      expect.any(String),
      { service: 'groq' },
      expect.objectContaining({
        messages: expect.arrayContaining([{ role: 'user', content: 'Hi' }]),
      }),
    )

    const claude = run('anthropic', (requestId) => [
      { requestId, kind: 'event', data: { type: 'message_stop' } },
      { requestId, kind: 'done', data: null },
    ])
    await claude.done
    expect(claude.events).toEqual([{ type: 'message_stop' }])
  })

  it('fails with the words of the service and stops the stream', async () => {
    const chat = run('ollama', (requestId) => [
      { requestId, kind: 'event', data: { error: 'model requires more memory' } },
    ])
    await expect(chat.done).rejects.toThrow('more memory')
    expect(chat.platform.aiCancel).toHaveBeenCalled()
  })
})
