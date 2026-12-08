/** Rama, ficheros sin commitear (modificados, añadidos o nuevos, borrados) y commits por subir y bajar. */
export type GitInfo = { branch: string; modified: number; added: number; deleted: number; ahead: number; behind: number }

export type Cockpit = {
  dir?: string
  worktree?: string
  git?: GitInfo
  /** Worktrees del repo aparte del principal (sin los que git ya da por borrados). */
  worktrees?: number
  model?: string
  effort?: string
  /** Permission mode as settings spell it (`auto`, `plan`…). */
  mode?: string
  /** Context fill over the auto-compact window, as /context shows it; absent before a measured response. */
  ctx?: number
  h5?: number
  /** When the 5h window resets, epoch ms. */
  h5reset?: number
  d7?: number
}

declare module 'claude-code' {
  interface PluginState {
    cockpit: {
      line: Cockpit
    }
  }
}
