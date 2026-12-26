import { computed, watch } from 'vue'
import { DEFAULT_PI_MAIN, isPiPartId, piMainFile } from '@/services/piFiles'
import { useCompilerStore } from '@/stores/compiler'
import { useProjectStore } from '@/stores/project'

/** Every board gets a program the first time it is seen: a sketch, or main.py on a Raspberry Pi. */
export function useBoardFiles() {
  const project = useProjectStore()
  const compiler = useCompilerStore()
  const pis = computed(() => project.project.parts.filter((p) => isPiPartId(p.partId)))

  watch(
    pis,
    (list) => {
      for (const pi of list) {
        project.ensureDeviceSketch(pi.id, 'python', piMainFile(pi.id), DEFAULT_PI_MAIN)
      }
    },
    { immediate: true },
  )
  watch(
    () => compiler.arduinoBoards,
    (boards) => {
      for (const board of boards) compiler.ensureBoardSketch(board)
    },
    { immediate: true },
  )
}
