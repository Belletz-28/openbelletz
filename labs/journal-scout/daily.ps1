# Entry point for a scheduled run (docs/SCOUT.md): runs scout:day for yesterday, or
# scout:weekly with -Weekly, from the repo root, appending to .scratch/scout-daily.log.
# The scout never registers this itself; the owner creates the Task Scheduler entry.
param([switch]$Weekly)
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
New-Item -ItemType Directory -Force (Join-Path $root '.scratch') | Out-Null
$log = Join-Path $root '.scratch/scout-daily.log'
"=== $(Get-Date -Format s) $(if ($Weekly) { 'weekly' } else { 'day' }) ===" | Add-Content $log
if ($Weekly) { bun run scout:weekly *>> $log } else { bun run scout:day *>> $log }
exit $LASTEXITCODE
