import type { InjectionKey } from 'vue'
import type { createPiTerminalHost } from '@/components/terminal/piTerminalHost'

/** The terminal sessions of the Raspberry Pis, kept by the side panel. */
export const piTerminalKey: InjectionKey<ReturnType<typeof createPiTerminalHost>> =
  Symbol('pi-terminals')
