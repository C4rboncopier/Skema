import { describe, expect, it } from 'vitest'
import type { ApiMessage, ModelRequest, StreamEvent } from '@/types/assistant'
import { buildTools } from './assistantTools'
import { createChatReader, plainSchema, portable, toChatBody, toOllamaBody } from './chatFormat'
import { createStreamAccumulator } from './streamAccumulator'

/** Feeds a service's stream through the reader, like the app does. */
function read(chunks: unknown[]) {
  let text = ''
  const accumulator = createStreamAccumulator((d) => (text += d))
  const push = (e: StreamEvent) => accumulator.push(e)
  const reader = createChatReader(push)
  for (const chunk of chunks) reader.push(chunk)
  reader.end()
  return { ...accumulator.finish(), text }
}
const chunk = (delta: object, finish_reason: string | null = null) => ({
  choices: [{ index: 0, delta, finish_reason }],
})

const request: ModelRequest = {
  model: 'm',
  max_tokens: 100,
  system: 'Be brief.',
  tools: [{ name: 'add_part', description: 'Adds.', input_schema: { type: 'object' } }],
  messages: [
    { role: 'user', content: 'Add an LED' },
    {
      role: 'assistant',
      content: [
        { type: 'reasoning', message: { reasoning_content: 'hm' } },
        { type: 'text', text: 'Sure.' },
        {
          type: 'tool_use',
          id: 'c1',
          name: 'add_part',
          input: { id: 'led1' },
          extra: { extra_content: { google: { thought_signature: 's' } } },
        },
      ],
    },
    {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'c1', content: 'Queued' },
        {
          type: 'tool_result',
          tool_use_id: 'c2',
          is_error: true,
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'x' } },
            { type: 'text', text: 'Bad pin' },
          ],
        },
      ],
    },
  ],
}

describe('requests', () => {
  it('writes an OpenAI-style request', () => {
    const body = toChatBody(request)
    expect(body.model).toBe('m')
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: { name: 'add_part', description: 'Adds.', parameters: { type: 'object' } },
      },
    ])
    expect(body.messages).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Add an LED' },
      {
        role: 'assistant',
        content: 'Sure.',
        reasoning_content: 'hm',
        tool_calls: [
          {
            id: 'c1',
            type: 'function',
            function: { name: 'add_part', arguments: '{"id":"led1"}' },
            extra_content: { google: { thought_signature: 's' } },
          },
        ],
      },
      { role: 'tool', tool_call_id: 'c1', content: 'Queued' },
      {
        role: 'tool',
        tool_call_id: 'c2',
        content: 'Error: (A picture this model cannot see.)\nBad pin',
      },
    ])
    // Newer OpenAI models refuse `max_tokens`.
    expect(body).not.toHaveProperty('max_tokens')
  })

  it('writes an Ollama request with room for the project', () => {
    const body = toOllamaBody(request)
    expect(body.options).toMatchObject({ num_ctx: 16384 })
    expect(body.messages.slice(2)).toEqual([
      {
        role: 'assistant',
        content: 'Sure.',
        tool_calls: [{ function: { name: 'add_part', arguments: { id: 'led1' } } }],
      },
      { role: 'tool', tool_name: 'add_part', content: 'Queued' },
      expect.objectContaining({ role: 'tool' }),
    ])
  })

  it('describes inputs with the plain rules every service reads', () => {
    const point = {
      type: 'array',
      prefixItems: [{ type: 'number', exclusiveMinimum: 0 }, { type: 'number' }],
      items: false,
    }
    expect(
      plainSchema({
        type: 'object',
        properties: {
          pattern: point,
          kind: { const: 'led' },
          by: { oneOf: [{ type: 'string', pattern: '^a' }, { type: 'null' }], default: null },
          map: { type: 'object', propertyNames: { type: 'string' }, additionalProperties: {} },
        },
        required: ['pattern'],
        additionalProperties: false,
      }),
    ).toEqual({
      type: 'object',
      properties: {
        pattern: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
        kind: { type: 'string', enum: ['led'] },
        by: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        map: { type: 'object' },
      },
      required: ['pattern'],
    })
    const all = JSON.stringify(buildTools('suggest').map((t) => plainSchema(t.input_schema)))
    expect(all).not.toMatch(/"(\$ref|prefixItems|const|oneOf|allOf|items":false)/)
  })

  it('leaves out empty answers and what only one service understands', () => {
    const history: ApiMessage[] = [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: [{ type: 'thinking', thinking: 'x', signature: 'y' }] },
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'toolu_01.a:b', name: 'n', input: {}, extra: { x: 1 } }],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'toolu_01.a:b', content: 'ok' }],
      },
    ]
    // Services disagree about ids. Nine letters and digits suit the strictest one.
    expect(portable(history)).toEqual([
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'call00001', name: 'n', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call00001', content: 'ok' }] },
    ])
  })
})

describe('streams', () => {
  it('reads text as it comes', () => {
    const turn = read([
      chunk({ role: 'assistant', content: 'Hel' }),
      chunk({ content: 'lo' }, 'stop'),
    ])
    expect(turn.text).toBe('Hello')
    expect(turn.stopReason).toBe('end_turn')
    expect(turn.content).toEqual([{ type: 'text', text: 'Hello' }])
  })

  it('keeps calls apart that a server sends under one index, and gives short ids', () => {
    const turn = read([
      chunk({
        tool_calls: [
          { index: 0, id: 'c1', function: { name: 'a', arguments: '{"x":1}' } },
          { index: 0, id: 'c2', function: { name: 'b', arguments: '{"y":2}' } },
        ],
      }),
      chunk({ tool_calls: [{ function: { name: 'c', arguments: '{}' } }] }, 'tool_calls'),
    ])
    expect(turn.content.map((b) => [b.name, b.input])).toEqual([
      ['a', { x: 1 }],
      ['b', { y: 2 }],
      ['c', {}],
    ])
    expect(turn.content[2]!.id).toMatch(/^[a-z0-9]{9}$/)
  })

  it('joins two tool calls sent in pieces and keeps their extra fields', () => {
    const call = (index: number, rest: object) => chunk({ tool_calls: [{ index, ...rest }] })
    const turn = read([
      chunk({ reasoning_content: 'let me ' }),
      chunk({ reasoning_content: 'see' }),
      call(0, {
        id: 'c1',
        type: 'function',
        function: { name: 'list_parts', arguments: '' },
        extra_content: { google: { thought_signature: 's' } },
      }),
      call(0, { function: { arguments: '{"query":' } }),
      call(1, { id: 'c2', function: { name: 'get_project', arguments: '{}' } }),
      call(0, { function: { arguments: '"led"}' } }),
      chunk({}, 'tool_calls'),
      { choices: [], usage: {} },
    ])
    expect(turn.stopReason).toBe('tool_use')
    expect(turn.content).toEqual([
      { type: 'reasoning', message: { reasoning_content: 'let me see' } },
      {
        type: 'tool_use',
        id: 'c1',
        name: 'list_parts',
        input: { query: 'led' },
        extra: { extra_content: { google: { thought_signature: 's' } } },
      },
      { type: 'tool_use', id: 'c2', name: 'get_project', input: {} },
    ])
  })

  it('reads calls without an index or an id, whole at once', () => {
    const one = { type: 'function', function: { name: 'get_project', arguments: '{}' } }
    const turn = read([chunk({ tool_calls: [one] }), chunk({ tool_calls: [one] }, 'stop')])
    const calls = turn.content.filter((b) => b.type === 'tool_use')
    expect(calls).toHaveLength(2)
    expect(new Set(calls.map((c) => c.id)).size).toBe(2)
    expect(turn.stopReason).toBe('tool_use')
  })

  it('reads Ollama', () => {
    const turn = read([
      { message: { role: 'assistant', content: 'One' }, done: false },
      {
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [{ function: { name: 'list_parts', arguments: { query: 'led' } } }],
        },
        done: false,
      },
      { message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' },
    ])
    expect(turn.text).toBe('One')
    expect(turn.stopReason).toBe('tool_use')
    expect(turn.content[1]).toMatchObject({ name: 'list_parts', input: { query: 'led' } })
  })

  it('reads an answer that is cut off, and text in parts', () => {
    const turn = read([
      chunk({ content: [{ type: 'thinking' }, { type: 'text', text: 'Hi' }] }, 'length'),
    ])
    expect(turn.text).toBe('Hi')
    expect(turn.stopReason).toBe('max_tokens')
  })

  it('fails with words when the service sends an error, refuses or says nothing', () => {
    expect(() => read([{ error: { message: 'Overloaded' } }])).toThrow('Overloaded')
    expect(() => read([{ error: 'model requires more memory' }])).toThrow('more memory')
    expect(() => read([chunk({}, 'content_filter')])).toThrow('declined')
    expect(() => read([])).toThrow('no answer')
  })
})
