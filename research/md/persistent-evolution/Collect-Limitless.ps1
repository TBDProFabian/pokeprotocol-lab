param(
    [Parameter(Mandatory = $true)][string]$Snapshot,
    [Parameter(Mandatory = $true)][string]$AsOf
)
$ErrorActionPreference = 'Stop'
$Collector = Join-Path $PSScriptRoot 'collect_limitless.py'
& py -3.12 $Collector $Snapshot --as-of $AsOf
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
