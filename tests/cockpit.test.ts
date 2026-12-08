import { expect, test } from 'claude-code/testing'

import { MODES, bar, countWorktrees, isSynced, modelTag, parseGit, untilReset, worktreeOf } from '../hooks/line'

test('modelo como en el panel: familia, versión y esfuerzo', async () => {
  expect(modelTag('claude-sonnet-5-5[1m]', 'medium')).toEqual({ text: 'Son-5.5-Med', color: 'blue' })
  expect(modelTag('claude-opus-5-5', undefined)?.text).toBe('Opu-5.5')
  expect(modelTag('Default (recommended)', undefined)).toBeUndefined()
})

test('git: modificados, añadidos (también los nuevos sin seguimiento), borrados y commits; detached con su commit', async () => {
  const out = ['# branch.oid abcdef1234', '# branch.head main', '# branch.ab +2 -1', '1 .M N... a', '1 M. N... b', '2 R. N... c', '1 A. N... d', '? e.png', '? f/', '1 .D N... g'].join('\n')
  expect(parseGit(out)).toEqual({ branch: 'main', modified: 3, added: 3, deleted: 1, ahead: 2, behind: 1 })
  const clean = parseGit('# branch.oid abcdef1234\n# branch.head (detached)\n')
  expect(clean).toEqual({ branch: '@abcdef1', modified: 0, added: 0, deleted: 0, ahead: 0, behind: 0 })
  expect(clean && isSynced(clean)).toBe(true)
  expect(isSynced({ branch: 'main', modified: 0, added: 0, deleted: 0, ahead: 1, behind: 0 })).toBe(false)
  expect(parseGit('')).toBeUndefined()
})

test('worktrees: los que hay aparte del principal, sin los que git da por borrados', async () => {
  const out = 'worktree /r\nHEAD a\nbranch refs/heads/main\n\nworktree /r/.claude/worktrees/a\nHEAD b\nbranch refs/heads/x\n\nworktree /r/.claude/worktrees/b\nHEAD c\nlocked spike\n\nworktree /r/.claude/worktrees/c\nHEAD d\nprunable gitdir file points to non-existent location\n'
  expect(countWorktrees(out)).toBe(2)
  expect(countWorktrees('worktree /r\nHEAD a\nbranch refs/heads/main\n')).toBe(0)
})

test('barras, reset, worktree y modos', async () => {
  expect(bar(81)).toEqual({ cells: '▰▰▰▰▰▰▰▰▱▱', color: 'red', pct: 81 })
  expect(bar(9).color).toBe('green')
  expect(untilReset(1_000 + 2 * 3_600_000 + 5 * 60_000, 1_000)).toBe('2h05')
  expect(untilReset(500, 1_000)).toBeUndefined()
  expect(worktreeOf('/r/app/.claude/worktrees/fix-x/src')).toBe('fix-x')
  expect(MODES.auto?.label).toBe('⏵⏵ auto')
  expect(MODES.default).toBeUndefined()
})

test('la línea de estado se pinta con la carpeta y la línea de ayudas queda vacía', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.sleep', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: '/home/u/repos/app' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [] } }))
  on('state.get', { plugin: 'engine' } as never, () => ({ value: { value: 'auto', version: 1 } }) as never)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '# branch.head main\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  await $.session.start({ cwd: '/home/u/repos/app' } as never)
  await new Promise<void>(r => (globalThis as unknown as { setTimeout: (f: () => void, ms: number) => void }).setTimeout(r, 400))
  const ui = await $.ui.mount({ plugin: 'engine', component: 'StatusLine', surface: 'terminal', props: { text: null, isManaged: false, isWorking: false, maxRows: 5, columns: 80 } } as never)
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  // Sustituye la línea de estado entera: lo de debajo no se pinta, a propósito.
  expect(await ui.keepsBeneath()).toBe(false)
  await ui.unmount()
  expect(texts.filter(t => t.trim() && t.trim() !== '│')).toEqual(['app', 'main', ' ✓', 'Son-5.5'])
  const hint = await $.ui.mount({ plugin: 'engine', component: 'PromptHint', surface: 'terminal', props: { isDraft: false, isWorking: false, hint: '? for shortcuts' } } as never)
  expect((await hint.findAll({ type: 'Text' })).map(t => t.text)).toEqual([])
  expect(await hint.keepsBeneath()).toBe(false)
  await hint.unmount()
})
