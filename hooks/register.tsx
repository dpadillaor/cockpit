// La línea de estado, entera desde el mod (sin script ni procesos por cada respuesta):
//   1: carpeta │ rama ✓, o ~mod +nuevos -borrados  ↑↓ │ worktrees │ modelo  (el modo de permisos lo pinta Claude Code abajo; no se puede quitar)
// Las barras (ctx ▰▰▱▱ 23% · 5h ▰▱▱ 12% 2h10 · 7d ▰▰▱▱ 23%) van en la fila del pie, junto al modo.
// Se redibuja solo cuando algo cambia. Git se consulta al arrancar, tras herramientas que escriben
// y al mandar cada mensaje (por los cambios hechos fuera de Claude).
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderNode } from 'claude-code'

import type { Cockpit } from '../types'
import { bar, countWorktrees, isSynced, modelTag, parseGit, untilReset, worktreeOf } from './line'

const line = atom({ plugin: 'cockpit', key: 'line' } as const, {})

/** Herramientas tras las que puede haber cambiado git. */
const WRITES = new Set(['Bash', 'Edit', 'Write', 'NotebookEdit', 'MultiEdit'])
const GIT_DEBOUNCE_MS = 300

// Una consulta de git a la vez; si llega otra petición mientras tanto, se repite una vez al acabar.
let gitBusy = false
let gitAgain = false
/** La ventana de auto-compact (la de /context), leída una vez por modelo. */
let compactWindow: { model?: string; tokens?: number } = {}

async function set($: EngineInterface, patch: Partial<Cockpit>) {
  await update($, line, l => ({ ...l, ...patch }))
}

async function refreshGit($: EngineInterface) {
  if (gitBusy) {
    gitAgain = true
    return
  }
  gitBusy = true
  try {
    await $.clock.sleep(GIT_DEBOUNCE_MS)
    // La carpeta se vuelve a leer cada vez: `/cd` o un worktree la cambian sin reiniciar la sesión.
    const dir = (await $.session.cwd().catch(() => undefined)) ?? (await read($, line)).dir
    // core.fsmonitor=false: un .git/config de un repo ajeno podría hacer que `git status` ejecute un
    // programa suyo (fsmonitor). Los hooks del repo ya van apagados en $.process.run.
    const git = (args: string[]) =>
      $.process.run(['git', '-c', 'core.fsmonitor=false', '--no-optional-locks', ...args], { cwd: dir, timeoutMs: 5000 }).catch(() => undefined)
    // Las dos consultas a la vez: estado de la rama y worktrees.
    const [r, w] = await Promise.all([git(['status', '--porcelain=v2', '--branch']), git(['worktree', 'list', '--porcelain'])])
    await set($, {
      dir,
      worktree: dir ? worktreeOf(dir) : undefined,
      git: r && r.exitCode === 0 ? parseGit(r.stdout) : undefined,
      worktrees: w && w.exitCode === 0 ? countWorktrees(w.stdout) : undefined,
    })
  } finally {
    gitBusy = false
    if (gitAgain) {
      gitAgain = false
      void refreshGit($)
    }
  }
}

/** La ventana contra la que /context mide (400k con el 1M por defecto); una estimación local, una vez por modelo. */
async function compactTokens($: EngineInterface, model: string | undefined): Promise<number | undefined> {
  if (compactWindow.tokens && compactWindow.model === model) return compactWindow.tokens
  const u = await $.session.usage({ breakdown: 'summary' }).catch(() => undefined)
  const tokens = u?.context.breakdown?.rawMaxTokens
  if (tokens) compactWindow = { model, tokens }
  return tokens
}

async function measure($: EngineInterface, usage: { context: { tokens?: number; window: number }; rateLimits: { kind: string; percentUsed: number; resetsAt?: string }[] }) {
  const { tokens } = usage.context
  const win = tokens ? await compactTokens($, (await read($, line)).model) : undefined
  const h5 = usage.rateLimits.find(r => r.kind === 'five_hour')
  const d7 = usage.rateLimits.find(r => r.kind === 'seven_day')
  await set($, {
    ctx: tokens ? (tokens * 100) / (win ?? usage.context.window) : undefined,
    h5: h5?.percentUsed,
    h5reset: h5?.resetsAt ? Date.parse(h5.resetsAt) : undefined,
    d7: d7?.percentUsed,
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const dir = await $.session.cwd().catch(() => undefined)
    const model = await $.session.model().catch(() => undefined)
    const { value: mode } = await $.state.get({ plugin: 'engine', key: 'mode' })
    await set($, {
      dir,
      worktree: dir ? worktreeOf(dir) : undefined,
      model: modelTag(model, undefined) ? model : (await read($, line)).model,
      mode: typeof mode === 'string' ? mode : undefined,
    })
    void refreshGit($)
    void $.session.usage().then(u => measure($, u)).catch(() => undefined)
    return result
  })

  // shift+tab: el modo cambia y la línea se redibuja al momento.
  on('state.set', { plugin: 'engine', key: 'mode' }, async ($, e, next) => {
    if (typeof e.value === 'string') await set($, { mode: e.value })
    return next(e)
  })

  // Contexto y límites: el motor los empuja tras cada turno de main y cuando un límite se mueve.
  on('session.measure', async ($, e, next) => {
    await measure($, e)
    return next(e)
  })

  // Modelo y esfuerzo de main, de cada petición.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) {
      const l = await read($, line)
      const effort = typeof e.effort === 'string' ? e.effort : undefined
      if (l.model !== e.model || l.effort !== effort) await set($, { model: e.model, effort })
    }
    return yield* next(e)
  })

  // Lo que cambies tú fuera de Claude (editor, terminal) se ve al mandar el siguiente mensaje.
  on('prompt.submit', async ($, e, next) => {
    void refreshGit($)
    return next(e)
  })

  on('tool.run', async ($, e, next) => {
    const result = await next(e)
    if (WRITES.has(e.tool)) void refreshGit($)
    return result
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const l = await read($, line)
    const tag = modelTag(l.model, l.effort)

    // Línea 1: cada pieza presente, separadas por « │ ».
    const pieces: RenderNode[][] = [[<Text bold color="blue">{l.dir?.split('/').pop() ?? ''}</Text>]]
    if (l.git) {
      // ✓ solo limpio y al día; si no, ~modificados +añadidos -borrados y ↑↓ commits, lo que haya.
      const g = [<Text color="magenta">{l.git.branch}</Text>]
      if (isSynced(l.git)) g.push(<Text color="green"> ✓</Text>)
      if (l.git.modified > 0) g.push(<Text color="yellow"> ~{l.git.modified}</Text>)
      if (l.git.added > 0) g.push(<Text color="green"> +{l.git.added}</Text>)
      if (l.git.deleted > 0) g.push(<Text color="red"> -{l.git.deleted}</Text>)
      const local = l.git.modified + l.git.added + l.git.deleted > 0
      // Un hueco más separa lo sin commitear de los commits por subir y bajar, solo si hay de los dos.
      if (local && l.git.ahead + l.git.behind > 0) g.push(<Text> </Text>)
      if (l.git.ahead > 0) g.push(<Text color="cyan"> ↑{l.git.ahead}</Text>)
      if (l.git.behind > 0) g.push(<Text color="cyan"> ↓{l.git.behind}</Text>)
      pieces.push(g)
    }
    // Dentro de un worktree, su nombre; y cuántos hay en el repo («Worktrees: 3»), si hay alguno.
    if (l.worktree) pieces.push([<Text dimColor>wt </Text>, <Text>{l.worktree}</Text>])
    if (l.worktrees) pieces.push([<Text dimColor>Worktrees: </Text>, <Text>{l.worktrees}</Text>])
    if (tag) pieces.push([<Text color={tag.color}>{tag.text}</Text>])
    const first = <Box flexDirection="row">{pieces.flatMap((p, i) => (i === 0 ? p : [<Text dimColor> │ </Text>, ...p]))}</Box>

    return first
  })

  // La fila del pie, junto al modo de permisos que pinta Claude Code (no se puede quitar): en vez de
  // las ayudas (`? for shortcuts`, `esc to interrupt`…), las barras de contexto, 5h y 7d.
  on('ui.render', { component: 'PromptHint' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const l = await read($, line)
    const meters: RenderNode[] = []
    const meter = (label: string, pct: number | undefined, extra?: string) => {
      if (pct === undefined) return
      const b = bar(pct)
      if (meters.length > 0) meters.push(<Text dimColor>{' · '}</Text>)
      meters.push(<Text dimColor>{label} </Text>, <Text color={b.color}>{b.cells}</Text>, <Text> {b.pct}%</Text>)
      if (extra) meters.push(<Text dimColor> {extra}</Text>)
    }
    meter('ctx', l.ctx)
    meter('5h', l.h5, untilReset(l.h5reset, Date.now()))
    meter('7d', l.d7)
    return <Box flexDirection="row">{meters}</Box>
  })
}
