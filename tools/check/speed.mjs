// Speed of the built app on the 50-part project: start time, frames per second, memory, idle CPU.
//   node tools/perf/make-world-perf-project.mjs
//   node tools/check/speed.mjs <app.exe> <profile folder>
// Leave the computer alone while it runs (about 2 minutes). Windows only.
import { execFileSync } from 'node:child_process'
import { cpus } from 'node:os'
import { resolve } from 'node:path'
import { launch, sleep } from './app.mjs'

const [exe, profiles] = process.argv.slice(2)
const usable = []
for (let i = 0; i < 3; i++) {
  const app = await launch(exe, { profiles, limit: 40 })
  await app.until(`return !!tid('viewport-3d') && !!label('Run simulation')`, 'the editor')
  usable.push(Date.now() - app.started)
  await app.close()
  await sleep(700)
}
console.log('start to usable editor, 3 starts:', usable.join(', '), 'ms')

const app = await launch(exe, {
  profiles,
  limit: 150,
  args: [resolve('apps/desktop/perf/world-fifty-parts.skema')],
})
await app.until(`return store('project')?.parts.length === 50`, 'the project', 30_000)
console.log('start to 50-part project open:', Date.now() - app.started, 'ms')
await app.answerStartup()
await sleep(8000)

/** Memory (MB) and CPU seconds of the app and every process under it. */
const usage = () =>
  JSON.parse(
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
       $ids = @(${app.pid}); do { $n = $ids.Count; $ids = @($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId }).ProcessId | Select-Object -Unique) } while ($ids.Count -gt $n)
       $p = Get-Process -Id $ids -ErrorAction SilentlyContinue
       @{ mb = [math]::Round(($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB); cpu = ($p | Measure-Object CPU -Sum).Sum } | ConvertTo-Json -Compress`,
    ]).toString(),
  )
const a = usage()
const t = Date.now()
await sleep(6000)
const b = usage()
const cores = (b.cpu - a.cpu) / ((Date.now() - t) / 1000)
console.log(
  `idle with the project open: ${b.mb} MB, ${(cores * 100).toFixed(0)} % of one core (${((cores * 100) / cpus().length).toFixed(1)} % of the computer)`,
)

// Boards whose compiler is a separate download would stop the run; take them out (in memory only).
const gone = await app.js(`
  const p = store('project')
  const ids = p.parts.filter((x) => /esp|nodemcu|pico/i.test(x.partId) && !/base|shield/i.test(x.partId))
  for (const x of ids) p.run('remove_part', { id: x.id })
  return ids.map((x) => x.partId)`)
console.log('taken out:', gone.join(', '))
const VIEWS = { saved: '', close: `store('editor').requestCameraHome()`, top: `store('editor').requestCameraPreset('top')` }
const median = (v) => v.sort((x, y) => x - y)[v.length >> 1]
for (const running of [false, true]) {
  if (running) {
    await app.click('[aria-label="Run simulation"]')
    await app.until(`return store('simulation').status === 'running'`, 'running', 45_000)
    await sleep(2000)
  }
  for (const [view, code] of Object.entries(VIEWS)) {
    // The saved camera only comes with opening the file, so it is measured before the others move it.
    if (running && view === 'saved') continue
    await app.js(code)
    for (const level of ['high', 'medium', 'low']) {
      await app.js(`store('graphics').setSetting('${level}')`)
      await sleep(1500)
      const fps = []
      const ratio = []
      for (let i = 0; i < 8; i++) {
        await sleep(400)
        const [f, r] = await app.js(`return [store('editor').fps, store('simulation').realTimeRatio]`)
        fps.push(f)
        ratio.push(r)
      }
      console.log(
        `${running ? 'running' : 'idle   '} ${view.padEnd(5)} ${level.padEnd(6)} ${Math.round(median(fps))} fps (${Math.round(Math.min(...fps))} to ${Math.round(Math.max(...fps))})${running ? `, ${median(ratio).toFixed(2)}x` : ''}`,
      )
    }
  }
}
console.log('after the test:', usage().mb, 'MB')
await app.close()
