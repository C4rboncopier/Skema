import type { ApiBlock, ApiMessage, ModelRequest, StreamEvent } from '@/types/assistant'

/**
 * The assistant speaks the Messages API inside. These functions translate for services that speak
 * OpenAI's chat format, and for Ollama's own (which can be told how much text to keep in mind).
 *
 * Two extra block fields only travel back to the service they came from: a `reasoning` block, and
 * `extra` on a tool call (Gemini refuses a call that comes back without its signature).
 */

type Json = Record<string, unknown>

/** Text that fits a small computer: about 12 000 words of project, tools and chat. */
const OLLAMA_CONTEXT = 16384

function resultText(block: ApiBlock): string {
  const content = block.content
  const text =
    typeof content === 'string'
      ? content
      : ((content as ApiBlock[] | undefined) ?? [])
          .map((b) => (b.type === 'text' ? String(b.text) : '(A picture this model cannot see.)'))
          .join('\n')
  return block.is_error ? `Error: ${text}` : text
}

interface Dialect {
  toolCall(block: ApiBlock): Json
  toolResult(block: ApiBlock, toolName: string): Json
  /** Fields of a reasoning block to send back. */
  reasoning(block: ApiBlock): Json
}

function toMessages(request: ModelRequest, dialect: Dialect): Json[] {
  const out: Json[] = [{ role: 'system', content: request.system }]
  const names = new Map<string, string>()
  for (const { role, content } of request.messages) {
    if (typeof content === 'string') {
      out.push({ role, content })
      continue
    }
    const text = content
      .filter((b) => b.type === 'text')
      .map((b) => String(b.text))
      .join('\n')
    if (role === 'user') {
      for (const b of content) {
        if (b.type !== 'tool_result') continue
        out.push(dialect.toolResult(b, names.get(String(b.tool_use_id)) ?? ''))
      }
      if (text) out.push({ role, content: text })
      continue
    }
    const calls = content.filter((b) => b.type === 'tool_use')
    for (const c of calls) names.set(String(c.id), String(c.name))
    if (!text && calls.length === 0) continue
    out.push({
      role,
      content: text,
      ...Object.assign({}, ...content.filter((b) => b.type === 'reasoning').map(dialect.reasoning)),
      ...(calls.length ? { tool_calls: calls.map(dialect.toolCall) } : {}),
    })
  }
  return out
}

/** Rules every service reads. The rest is left out: Skema checks the input itself anyway. */
const PLAIN = new Set([
  'type',
  'description',
  'enum',
  'required',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
])

export function plainSchema(schema: unknown): Json {
  const source = (schema && typeof schema === 'object' ? schema : {}) as Json
  const out: Json = {}
  for (const [key, value] of Object.entries(source)) {
    if (PLAIN.has(key)) out[key] = value
    else if (key === 'properties') {
      out.properties = Object.fromEntries(
        Object.entries(value as Json).map(([name, s]) => [name, plainSchema(s)]),
      )
    } else if (key === 'items' && value && typeof value === 'object') out.items = plainSchema(value)
    else if (key === 'anyOf' || key === 'oneOf') out.anyOf = (value as unknown[]).map(plainSchema)
    else if (key === 'const') {
      out.enum = [value]
      out.type ??= typeof value
    }
  }
  // A fixed list such as [x, y, z].
  const fixed = source.prefixItems as unknown[] | undefined
  if (fixed?.length) {
    const kinds = [...new Set(fixed.map((s) => JSON.stringify(plainSchema(s))))].map(
      (s) => JSON.parse(s) as Json,
    )
    out.items = kinds.length === 1 ? kinds[0] : { anyOf: kinds }
    out.minItems = fixed.length
    out.maxItems = fixed.length
  }
  return out
}

const toTools = (request: ModelRequest) =>
  request.tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: plainSchema(t.input_schema) },
  }))

export function toChatBody(request: ModelRequest) {
  return {
    model: request.model,
    messages: toMessages(request, {
      toolCall: (b) => ({
        id: b.id,
        type: 'function',
        function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        ...(b.extra as Json | undefined),
      }),
      toolResult: (b) => ({
        role: 'tool',
        tool_call_id: b.tool_use_id,
        content: resultText(b),
      }),
      reasoning: (b) => b.message as Json,
    }),
    tools: toTools(request),
  }
}

export function toOllamaBody(request: ModelRequest) {
  return {
    model: request.model,
    messages: toMessages(request, {
      toolCall: (b) => ({ function: { name: b.name, arguments: b.input ?? {} } }),
      toolResult: (b, tool_name) => ({ role: 'tool', tool_name, content: resultText(b) }),
      reasoning: () => ({}),
    }),
    tools: toTools(request),
    think: false,
    options: { num_ctx: OLLAMA_CONTEXT },
  }
}

/**
 * The history without what only the service it came from understands. Calls get new ids, because
 * services disagree about their form: nine letters and digits suit the strictest one.
 */
export function portable(messages: readonly ApiMessage[]): ApiMessage[] {
  const ids = new Map<unknown, string>()
  const newId = (id: unknown) => {
    if (!ids.has(id)) ids.set(id, `call${String(ids.size + 1).padStart(5, '0')}`)
    return ids.get(id)!
  }
  return messages.flatMap((m): ApiMessage[] => {
    if (typeof m.content === 'string') return [m]
    const content = m.content
      .filter((b) => !['thinking', 'redacted_thinking', 'reasoning'].includes(b.type))
      .map((b) => {
        const copy = { ...b }
        delete copy.extra
        if (b.type === 'tool_use') copy.id = newId(b.id)
        if (b.type === 'tool_result') copy.tool_use_id = newId(b.tool_use_id)
        return copy
      })
    return content.length ? [{ ...m, content }] : []
  })
}

const asText = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part: Json) => (part.type === 'text' ? String(part.text ?? '') : '')).join('')
      : ''

interface Call {
  id: string
  name: string
  json: string
  extra: Json
}

const REASONING = 0
const TEXT = 1
const FIRST_CALL = 2

/** Reads a chat stream (OpenAI's or Ollama's) and gives the assistant's own stream events. */
export function createChatReader(emit: (event: StreamEvent) => void) {
  const calls: Call[] = []
  /** Where the call with a given index of the service is kept. */
  const slots = new Map<number, Call>()
  const reasoning: { reasoning_content?: string; reasoning_details?: unknown[] } = {}
  let hasText = false
  let finish: string | null = null

  function onToolCall(raw: Json) {
    const { index, id, function: fn, ...extra } = raw as Json & { function?: Json }
    delete extra.type
    let call = typeof index === 'number' ? slots.get(index) : undefined
    // Some servers send every call under index 0: another id is another call.
    if (!call || (id && String(id) !== call.id)) {
      call = {
        id: String(id || crypto.randomUUID().replaceAll('-', '').slice(0, 9)),
        name: '',
        json: '',
        extra: {},
      }
      calls.push(call)
      if (typeof index === 'number') slots.set(index, call)
    }
    if (fn?.name) call.name = String(fn.name)
    const args = fn?.arguments
    call.json += typeof args === 'string' ? args : args ? JSON.stringify(args) : ''
    Object.assign(call.extra, extra)
  }

  function onMessage(message: Json) {
    const text = asText(message.content)
    if (text) {
      if (!hasText) {
        emit({
          type: 'content_block_start',
          index: TEXT,
          content_block: { type: 'text', text: '' },
        })
      }
      hasText = true
      emit({ type: 'content_block_delta', index: TEXT, delta: { type: 'text_delta', text } })
    }
    if (typeof message.reasoning_content === 'string') {
      reasoning.reasoning_content = (reasoning.reasoning_content ?? '') + message.reasoning_content
    }
    if (Array.isArray(message.reasoning_details)) {
      reasoning.reasoning_details = [
        ...(reasoning.reasoning_details ?? []),
        ...(message.reasoning_details as unknown[]),
      ]
    }
    for (const call of (message.tool_calls as Json[] | undefined) ?? []) onToolCall(call)
  }

  return {
    push(data: unknown): void {
      const body = data as Json
      if (body.error) {
        const said = typeof body.error === 'string' ? body.error : (body.error as Json).message
        throw new Error(String(said ?? 'The model stream failed.'))
      }
      const choice = (body.choices as Json[] | undefined)?.[0]
      const message = (choice?.delta ?? choice?.message ?? body.message) as Json | undefined
      if (message) onMessage(message)
      const reason = choice?.finish_reason ?? body.done_reason
      if (reason) finish = String(reason)
    },
    end(): void {
      if (finish === 'content_filter') throw new Error('The model declined to answer this.')
      if (!hasText && calls.length === 0) {
        throw new Error('The model gave no answer. Try again, or choose another model.')
      }
      if (Object.keys(reasoning).length > 0) {
        emit({
          type: 'content_block_start',
          index: REASONING,
          content_block: { type: 'reasoning', message: reasoning },
        })
      }
      calls.forEach((call, i) => {
        const index = FIRST_CALL + i
        emit({
          type: 'content_block_start',
          index,
          content_block: {
            type: 'tool_use',
            id: call.id,
            name: call.name,
            input: {},
            ...(Object.keys(call.extra).length ? { extra: call.extra } : {}),
          },
        })
        emit({
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json: call.json },
        })
        emit({ type: 'content_block_stop', index })
      })
      const stop_reason =
        finish === 'length' ? 'max_tokens' : calls.length > 0 ? 'tool_use' : 'end_turn'
      emit({ type: 'message_delta', delta: { stop_reason } })
    },
  }
}
