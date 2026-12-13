# Runs the launcher in dev mode. Adds Rust to PATH for shells opened before Rust was installed.
param([string]$Task = 'dev')
$cargo = Join-Path $env:USERPROFILE '.cargo\bin'
if (-not ($env:PATH -split ';' | Where-Object { $_ -eq $cargo })) { $env:PATH = "$cargo;$env:PATH" }
Set-Location (Join-Path $PSScriptRoot '..')
npm run $Task
