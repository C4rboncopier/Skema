import type { AiModelInfo } from '@skema/ui'

/** The AI services the assistant can use. The native side knows their addresses (`ai.rs`). */
export type ServiceId =
  | 'ollama'
  | 'anthropic'
  | 'gemini'
  | 'openai'
  | 'openrouter'
  | 'groq'
  | 'mistral'
  | 'deepseek'
  | 'custom'

export interface AiService {
  readonly id: ServiceId
  readonly name: string
  /** Who receives what is asked. */
  readonly company: string
  readonly key: 'needed' | 'optional' | 'none'
  /** Shown and used for a server the person runs. */
  readonly address?: string
  /** Where to make a key. */
  readonly keyPage?: string
  /** The model to start with, where one is a good choice for everyone. */
  readonly model?: string
  /** Runs on hardware with little room: fewer tools and shorter results. */
  readonly compact?: boolean
  readonly format: 'messages' | 'chat' | 'ollama'
}

export const AI_SERVICES: readonly AiService[] = [
  {
    id: 'ollama',
    name: 'Ollama',
    company: 'Ollama',
    key: 'none',
    address: 'http://127.0.0.1:11434',
    compact: true,
    format: 'ollama',
  },
  {
    id: 'anthropic',
    name: 'Claude',
    company: 'Anthropic',
    key: 'needed',
    keyPage: 'https://console.anthropic.com/settings/keys',
    model: 'claude-opus-5-6',
    format: 'messages',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    company: 'Google',
    key: 'needed',
    keyPage: 'https://aistudio.google.com/apikey',
    model: 'gemini-3.8-flash',
    format: 'chat',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    company: 'OpenAI',
    key: 'needed',
    keyPage: 'https://platform.openai.com/api-keys',
    format: 'chat',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    company: 'OpenRouter',
    key: 'needed',
    keyPage: 'https://openrouter.ai/settings/keys',
    format: 'chat',
  },
  {
    id: 'groq',
    name: 'Groq',
    company: 'Groq',
    key: 'needed',
    keyPage: 'https://console.groq.com/keys',
    format: 'chat',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    company: 'Mistral',
    key: 'needed',
    keyPage: 'https://console.mistral.ai/api-keys',
    format: 'chat',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    company: 'DeepSeek',
    key: 'needed',
    keyPage: 'https://platform.deepseek.com/api_keys',
    format: 'chat',
  },
  {
    id: 'custom',
    name: 'Another server',
    company: 'the server at this address',
    key: 'optional',
    address: 'http://127.0.0.1:1234/v1',
    compact: true,
    format: 'chat',
  },
]

export const serviceOf = (id: string): AiService =>
  AI_SERVICES.find((s) => s.id === id) ?? AI_SERVICES.find((s) => s.id === 'anthropic')!

/** Models that do something else than chat. */
const NOT_CHAT =
  /embed|whisper|tts|dall-e|image|audio|moderation|realtime|transcri|sora|veo|imagen|guard|ocr|rerank|babbage|davinci|speech|voxtral|aqa/i

/** The models worth choosing from: they chat and, where the service says so, can use tools. */
export function usableModels(service: AiService, models: readonly AiModelInfo[]): AiModelInfo[] {
  const list = models.filter(
    (m) =>
      m.tools !== false &&
      (service.id === 'ollama' || service.id === 'custom' || !NOT_CHAT.test(m.id)),
  )
  return service.id === 'anthropic'
    ? list
    : list.sort((a, b) => a.displayName.localeCompare(b.displayName))
}

/** Keeps the saved choice while the service offers it. Empty = the person has to choose. */
export function pickModel(
  service: AiService,
  models: readonly AiModelInfo[],
  saved: string,
): string {
  const offers = (id: string | undefined) => models.some((m) => m.id === id)
  if (offers(saved)) return saved
  if (service.model && offers(service.model)) return service.model
  if (service.id === 'ollama' || service.id === 'anthropic' || models.length === 1) {
    return models[0]?.id ?? ''
  }
  return ''
}

/** Ollama also offers models that run on its own computers. */
export const leavesComputer = (service: AiService, model: string) =>
  service.id === 'ollama' && /[:-]cloud$/.test(model)
