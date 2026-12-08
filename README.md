# cockpit

A status line for Claude Code, drawn by a mod instead of a shell script: no process per answer except `git`.

```
spec-studio │ main ~1 +30  ↑2 ↓1 │ Worktrees: 7 │ Son-5.5-Med
⏵⏵ auto mode on   ctx ▰▰▱▱ 18% · 5h ▰▱▱ 12% 2h10 · 7d ▰▰▱ 23%
```

- **Line 1**: folder name; branch with `✓` when clean and in sync, otherwise `~modified +added -deleted` and `↑ahead ↓behind` (against the last fetch); the worktree you are in and how many the repo has; model and effort.
- **Footer row**: next to Claude Code's own permission-mode indicator (which cannot be hidden), the context bar (against the auto-compact window, as `/context` shows it) and the 5-hour and 7-day usage bars. The hint line (`? for shortcuts`…) is replaced.

Git is read at start, after tools that can write (Bash, Edit, Write…) and on each prompt; context and usage are pushed by Claude Code after each turn.

Install locally: add this folder as a `directory` marketplace in `~/.claude/settings.json` and enable `cockpit@cockpit`. Remove any `statusLine` command so it stops running in the background.
