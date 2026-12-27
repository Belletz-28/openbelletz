# Start or stop the dedicated llama.cpp server used by the journal scout.
# Port, context and model file come from sources.example.json (or sources.json), overridden by
# sources.local.json. Never touches other llama processes: -Stop only stops the PID this script recorded.
#
# Usage:  bun run scout:serve                     (starts, waits until healthy)
#         bun run scout:serve:stop                (stops only the server this script started)
#         pwsh labs/journal-scout/serve.ps1 -Model <file.gguf> [-Port 9933] [-Ctx 16384]
param([switch]$Stop, [string]$Model, [int]$Port, [int]$Ctx)
$ErrorActionPreference = 'Stop'
$scriptDir = $PSScriptRoot
$root = Split-Path -Parent (Split-Path -Parent $scriptDir)
$baseCfgPath = Join-Path $scriptDir 'sources.json'
if (-not (Test-Path $baseCfgPath)) { $baseCfgPath = Join-Path $scriptDir 'sources.example.json' }
$cfg = Get-Content $baseCfgPath -Raw | ConvertFrom-Json
$localPath = Join-Path $scriptDir 'sources.local.json'
if (Test-Path $localPath) {
  $local = Get-Content $localPath -Raw | ConvertFrom-Json
  if ($local.model) { foreach ($p in $local.model.PSObject.Properties) { $cfg.model | Add-Member -Force -NotePropertyName $p.Name -NotePropertyValue $p.Value } }
}
if (-not $Model) { $Model = $cfg.model.file }
if (-not $Port) { $Port = [int]$cfg.model.port }
if (-not $Ctx) { $Ctx = [int]$cfg.model.ctx }
if ($Port -eq 9931 -or $Port -eq 9932) { throw "Port $Port belongs to another server; the scout uses its own port (9933)." }
$base = "http://127.0.0.1:$Port"
$pidFile = Join-Path $root '.scratch/scout-server.pid'

if ($Stop) {
  if (Test-Path $pidFile) {
    $p = [int](Get-Content $pidFile)
    Stop-Process -Id $p -ErrorAction SilentlyContinue
    Remove-Item $pidFile
    "Stopped scout server (PID $p)."
  } else { "No scout server started by this script." }
  exit 0
}

$running = $null
try { $running = ((Invoke-RestMethod "$base/v1/models" -TimeoutSec 2).data | Select-Object -First 1).id } catch {}
if ($running) {
  if ($running -like "*$([IO.Path]::GetFileNameWithoutExtension($Model))*") { "Already running on $Port ($running)."; exit 0 }
  throw "Port $Port is serving '$running', not $Model. Stop it with -Stop if this script started it."
}

$path = $Model
if (-not (Test-Path $path)) {
  $path = Get-ChildItem (Join-Path $env:USERPROFILE '.cache/huggingface/hub') -Recurse -Filter $Model -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $path -or -not (Test-Path $path)) { throw "Model $Model not found in the Hugging Face cache." }

New-Item -ItemType Directory -Force (Split-Path $pidFile) | Out-Null
$llamaArgs = @('serve','-m',$path,'--host','127.0.0.1','--port',$Port,'-c',$Ctx,'-np','1','-ngl','all','-fa','on','--jinja','--spec-type','none')
$proc = Start-Process llama -ArgumentList $llamaArgs -WindowStyle Hidden -PassThru
$proc.Id | Set-Content $pidFile

for ($i = 0; $i -lt 180; $i++) {
  Start-Sleep 1
  try { Invoke-RestMethod "$base/health" -TimeoutSec 2 | Out-Null; "Scout server ready on $Port (PID $($proc.Id), $([IO.Path]::GetFileName($path)))."; exit 0 } catch {}
  if ($proc.HasExited) { Remove-Item $pidFile -ErrorAction SilentlyContinue; throw "llama exited with code $($proc.ExitCode)." }
}
throw "Server did not become healthy within 180 s."
