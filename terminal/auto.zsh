#!/bin/zsh -f
# Entry point from the interactive shell. The external Codex binary stays on
# PATH so editors, subprocesses and the PTY relay always resolve it directly.
emulate -L zsh
root=${0:A:h:h}
if [[ ! -x "$root/nightdye" || ! -r "$root/terminal/main.cjs" || ! -r "$root/terminal/pty.c" ]] ||
   ! command -v node >/dev/null; then
  exec codex "$@"
fi

# Only identify the first positional argument as a subcommand. An option
# value, an initial prompt, or a saved session name can itself be "exec".
value=0
positional=0
for arg in "$@"; do
  if (( value )); then
    value=0
    continue
  fi
  case "$arg" in
    --) break ;;
    --help|-h|--version|-V|--no-alt-screen) exec codex "$@" ;;
    -c|--config|--enable|--disable|--remote|--remote-auth-token-env|--env|-i|--image|-m|--model|--local-provider|-p|--profile|-s|--sandbox|-C|--cd|--add-dir|-a|--ask-for-approval)
      value=1
      continue ;;
    -*) continue ;;
  esac
  if (( ! positional )); then
    case "$arg" in
      exec|e|review|login|logout|mcp|mcp-server|plugin|app-server|remote-control|app|completion|update|doctor|sandbox|debug|queue|archive|delete|migrate-rollouts|migrate-nfs-db|unarchive|exec-server|features|help|apply)
        exec codex "$@" ;;
    esac
    positional=1
  fi
done
scene=${NIGHTDYE_SCENE:-${AFTERGLOW_SCENE:-}}
if [[ -n $scene ]]; then
  exec "$root/nightdye" --scene "$scene" -- "$@"
fi
exec "$root/nightdye" -- "$@"
