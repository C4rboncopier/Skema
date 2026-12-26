import type { AiTarget, Platform } from '@skema/ui'
import type { AiProvider, ModelRequest, StreamEvent } from '@/types/assistant'
import { createChatReader, toChatBody, toOllamaBody } from './chatFormat'
import type { AiService } from './services'

/** Streams through Rust, so the API key never reaches the webview (ADR-058). */
export function createTauriProvider(
  platform: Platform,
  service: AiService,
  target: AiTarget,
): AiProvider {
  const bodyOf = (request: ModelRequest) =>
    service.format === 'messages'
      ? request
      : service.format === 'ollama'
        ? toOllamaBody(request)
        : toChatBody(request)
  return {
    async stream(request: ModelRequest, onEvent: (e: StreamEvent) => void, signal?: AbortSignal) {
      const requestId = crypto.randomUUID()
      const reader = service.format === 'messages' ? null : createChatReader(onEvent)
      await new Promise<void>((resolve, reject) => {
        let off: (() => void) | null = null
        const finish = (error?: Error) => {
          off?.()
          signal?.removeEventListener('abort', onAbort)
          if (error) reject(error)
          else resolve()
        }
        const onAbort = () => {
          void platform.aiCancel(requestId)
          finish()
        }
        void platform
          .onAiStream((message) => {
            if (message.requestId !== requestId) return
            if (message.kind === 'error') return finish(new Error(message.data))
            try {
              if (message.kind === 'done') {
                reader?.end()
                finish()
              } else if (reader) reader.push(message.data)
              else onEvent(message.data as StreamEvent)
            } catch (e) {
              if (message.kind === 'event') void platform.aiCancel(requestId)
              finish(e instanceof Error ? e : new Error(String(e)))
            }
          })
          .then((unlisten) => {
            off = unlisten
            if (signal?.aborted) return onAbort()
            signal?.addEventListener('abort', onAbort)
            return platform
              .aiStreamMessage(
                requestId,
                target,
                bodyOf(request) as unknown as Record<string, unknown>,
              )
              .catch((e: unknown) => finish(new Error(e instanceof Error ? e.message : String(e))))
          })
      })
    },
  }
}
