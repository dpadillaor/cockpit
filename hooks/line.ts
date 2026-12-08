// Lo que se pinta, sin el motor: textos cortos y colores, para poder probarlo aparte.
import type { GitInfo } from '../types'

/** El modo como lo escribe Claude Code (`⏵⏵ auto mode on`), en corto y con su color; `default` no se muestra. */
export const MODES: Record<string, { label: string; color: string }> = {
  acceptEdits: { label: '⏵⏵ edits', color: 'autoAccept' },
  plan: { label: '⏸ plan', color: 'planMode' },
  auto: { label: '⏵⏵ auto', color: 'warning' },
  bypassPermissions: { label: '⏵⏵ bypass', color: 'error' },
  dontAsk: { label: '⏵⏵ dontAsk', color: 'error' },
}

const FAMILY: Record<string, [string, string]> = {
  opus: ['Opu', 'magenta'],
  sonnet: ['Son', 'blue'],
  haiku: ['Hak', 'green'],
  fable: ['Fab', 'yellow'],
}
const EFFORT: Record<string, string> = { low: 'Low', medium: 'Med', high: 'High', xhigh: 'XHi', max: 'Max' }

/** «claude-sonnet-5-5[1m]» + medium → «Son-5.5-Med», en el color de su familia. */
export function modelTag(model: string | undefined, effort: string | undefined): { text: string; color?: string } | undefined {
  const m = model?.toLowerCase().match(/(opus|sonnet|haiku|fable)[-_ ]?(\d+)?(?:[-.](\d+))?/)
  if (!m) return undefined
  const [fam, color] = FAMILY[m[1] ?? ''] ?? ['', undefined]
  const ver = m[2] ? `${m[2]}${m[3] ? `.${m[3]}` : ''}` : ''
  const eff = effort ? EFFORT[effort] ?? effort : ''
  return { text: [fam, ver, eff].filter(Boolean).join('-'), color }
}

/** Qué le pasa a un fichero según su `XY` de porcelain: borrado, añadido o modificado (renombrar cuenta como modificado). */
function kindOf(xy: string): 'deleted' | 'added' | 'modified' {
  if (xy.includes('D')) return 'deleted'
  if (xy.includes('A')) return 'added'
  return 'modified'
}

/** `git status --porcelain=v2 --branch` → rama, ficheros sin commitear por tipo y commits por subir y bajar. */
export function parseGit(out: string): GitInfo | undefined {
  let branch: string | undefined
  let oid = ''
  const g = { modified: 0, added: 0, deleted: 0, ahead: 0, behind: 0 }
  for (const line of out.split('\n')) {
    if (line.startsWith('# branch.head ')) branch = line.slice(14)
    else if (line.startsWith('# branch.oid ')) oid = line.slice(13, 20)
    else if (line.startsWith('# branch.ab ')) {
      const ab = line.match(/\+(\d+) -(\d+)/)
      g.ahead = Number(ab?.[1] ?? 0)
      g.behind = Number(ab?.[2] ?? 0)
    } else if (line.startsWith('? ')) g.added++
    else if (/^[12u] /.test(line)) g[kindOf(line.slice(2, 4))]++
  }
  if (!branch) return undefined
  return { branch: branch === '(detached)' ? `@${oid}` : branch, ...g }
}

/** Limpio y al día con el remoto: lo que dibuja el ✓. */
export function isSynced(g: GitInfo): boolean {
  return g.modified + g.added + g.deleted + g.ahead + g.behind === 0
}

/** `git worktree list --porcelain` → cuántos hay aparte del principal (el primero), sin los `prunable` (su carpeta ya no existe). */
export function countWorktrees(out: string): number {
  const blocks = out.split(/\n\s*\n/).filter(b => b.startsWith('worktree '))
  return blocks.slice(1).filter(b => !/^prunable\b/m.test(b)).length
}

/** El worktree de Claude Code en el que está la sesión: `…/.claude/worktrees/<nombre>`. */
export function worktreeOf(dir: string): string | undefined {
  return dir.match(/\/\.claude\/worktrees\/([^/]+)/)?.[1]
}

/** Barra de 10 casillas y su color: verde por debajo de 50, amarillo por debajo de 80, rojo después. */
export function bar(pct: number): { cells: string; color: string; pct: number } {
  const p = Math.max(0, Math.round(pct))
  const n = Math.min(10, Math.round(p / 10))
  return { cells: '▰'.repeat(n) + '▱'.repeat(10 - n), color: p >= 80 ? 'red' : p >= 50 ? 'yellow' : 'green', pct: p }
}

/** Lo que falta para el reset: «2h05»; nada si ya pasó. */
export function untilReset(at: number | undefined, now: number): string | undefined {
  if (!at) return undefined
  const s = Math.floor((at - now) / 1000)
  if (s <= 0) return undefined
  return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
}
