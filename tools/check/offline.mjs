// Opens a project given on the command line in a build without cloud settings, saves it, and lists
// what the app shows for accounts, sharing and the marketplace.
//   node tools/check/offline.mjs <app.exe> <screenshot folder> <profile folder> <project file>
import { readFileSync } from 'node:fs'
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, file] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles, args: [file], limit: 60 })
await app.until(`return store('project')?.parts.length > 0`, 'the project')
await sleep(1200)
await app.answerStartup()
const id = file.split(/[\\/]/).pop().split('.')[0]
await app.js(`store('project').run('rename_project', { name: 'Saved ${id}' }); document.activeElement?.blur()`)
await app.key('s', { ctrl: true })
await sleep(1000)
console.log(readFileSync(file, 'utf8').includes(`Saved ${id}`) ? 'ok   ' : 'FAIL ', `opened and saved ${file}`)
console.log('path in the app:', await app.js(`return store('projectFiles').currentFilePath`))
console.log('title:', await app.js(`return document.title`))
console.log('account:', await app.js(`return store('auth')?.status ?? 'not loaded'`))
console.log('marketplace available:', await app.js(`return store('market')?.available ?? 'not loaded'`))
console.log('share and sign-in controls:', await app.js(`return $$('button').filter((b) => b.getClientRects().length && /share|sign in|market|account/i.test(b.textContent + (b.getAttribute('aria-label') ?? ''))).map((b) => (b.getAttribute('aria-label') ?? b.textContent).trim() + (b.disabled ? ' (off)' : '') + ' | ' + (b.title || ''))`))
await app.shot(`offline-${id}`)
await app.js(`store('editor').setSettingsOpen(true)`)
await app.click('[data-testid="settings-tab-account"]')
await sleep(300)
await app.shot(`offline-account-${id}`)
console.log('account settings:', await app.js(`return document.querySelector('[role="dialog"]')?.innerText.slice(0, 700)`))
console.log('page errors:', JSON.stringify(app.errors))
await app.close()
