# Dot-sourced by the console profile. Leave the external Codex CLI on PATH.
function global:codex {
    $plain = Get-Command codex -All -CommandType Application,ExternalScript -ErrorAction Stop | Select-Object -First 1
    if ($MyInvocation.ExpectingInput) {
        $input | & $plain @args
        return
    }
    if ($MyInvocation.ScriptName -or $MyInvocation.PipelineLength -gt 1 -or
        [Console]::IsInputRedirected -or [Console]::IsOutputRedirected -or
        $env:TERM -eq 'dumb' -or $env:TERM_PROGRAM -eq 'Nightdye' -or
        ([Environment]::GetCommandLineArgs() -match '^-(NonI.*|c|Command.*|e|enc.*|f|File)$')) {
        & $plain @args
        return
    }

    # Match auto.zsh. Only the first positional argument can be a subcommand.
    $value = $false
    $positional = $false
    foreach ($arg in $args) {
        if ($value) { $value = $false; continue }
        if ($arg -eq '--') { break }
        if ($arg -cmatch '^(--help|-h|--version|-V|--no-alt-screen)$') {
            & $plain @args
            return
        }
        if ($arg -cmatch '^(-c|--config|--enable|--disable|--remote|--remote-auth-token-env|--env|-i|--image|-m|--model|--local-provider|-p|--profile|-s|--sandbox|-C|--cd|--add-dir|-a|--ask-for-approval)$') {
            $value = $true
            continue
        }
        if ($arg -like '-*' -or $positional) { continue }
        if ($arg -cmatch '^(exec|e|review|login|logout|mcp|mcp-server|plugin|app-server|remote-control|app|completion|update|doctor|sandbox|debug|queue|archive|delete|migrate-rollouts|migrate-nfs-db|unarchive|exec-server|features|help|apply)$') {
            & $plain @args
            return
        }
        $positional = $true
    }

    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $probe = Join-Path $PSScriptRoot 'windows.cjs'
    $launcher = Join-Path $PSScriptRoot '..\nightdye'
    if ($node -and (Test-Path -LiteralPath $probe) -and (Test-Path -LiteralPath $launcher)) {
        & $node $probe *> $null
        if ($LASTEXITCODE -eq 0) {
            $scene = $env:NIGHTDYE_SCENE
            if (!$scene) { $scene = $env:AFTERGLOW_SCENE }
            $options = @()
            if ($scene) { $options = @('--scene', $scene) }
            & $node $launcher @options '--' @args
            return
        }
    }
    & $plain @args
}
