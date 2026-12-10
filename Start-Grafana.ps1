<#
.SYNOPSIS
  Starts (or creates) the local Grafana used by the Spyglass Coach and Coaches Dashboard Grafana projects.
.DESCRIPTION
  * Binds to 127.0.0.1 only; anonymous users are read-only Viewers (sign in as admin to edit).
  * Installs the frser-sqlite-datasource plugin and mounts .\data (Spyglass snapshots) read-only at /var/lib/spyglass.
  * Dashboards persist in the docker volume sc-grafana-data.
  Use -Recreate after changing these settings (dashboards survive in the volume; re-run Update-Grafana.ps1 if not).
#>
[CmdletBinding()]
param(
    [string]$Name = 'sc-grafana-sim',
    [int]$Port = 3300,
    [string]$Image = 'grafana/grafana:latest',
    [switch]$Recreate
)
$ErrorActionPreference = 'Stop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker is not installed or not on PATH. Install Docker Desktop first.' }
$data = Join-Path $PSScriptRoot 'data'
New-Item -ItemType Directory -Force -Path $data | Out-Null

$existing = docker ps -a --filter "name=^$Name$" --format '{{.Status}}'
if ($existing -and $Recreate) { docker rm -f $Name | Out-Null; $existing = $null }
if ($existing) {
    $mounts = docker inspect $Name --format '{{range .Mounts}}{{.Destination}} {{end}}'
    if ($mounts -notmatch '/var/lib/spyglass') { Write-Warning "Container $Name has no Spyglass data mount. Run .\Start-Grafana.ps1 -Recreate" }
    if ($existing -notmatch '^Up') { docker start $Name | Out-Null }
} else {
    docker volume create sc-grafana-data | Out-Null
    docker run -d --name $Name -p "127.0.0.1:${Port}:3000" `
        -v sc-grafana-data:/var/lib/grafana -v "${data}:/var/lib/spyglass:ro" `
        -e GF_INSTALL_PLUGINS=frser-sqlite-datasource `
        -e GF_AUTH_ANONYMOUS_ENABLED=true -e GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer `
        -e GF_ANALYTICS_REPORTING_ENABLED=false -e GF_ANALYTICS_CHECK_FOR_UPDATES=false `
        $Image | Out-Null
}

$url = "http://127.0.0.1:$Port"
for ($i = 0; $i -lt 45; $i++) {
    try {
        Invoke-RestMethod "$url/api/health" | Out-Null
        $plugins = docker exec $Name ls /var/lib/grafana/plugins 2>$null
        if ($plugins -match 'frser-sqlite-datasource') { Write-Host "Grafana is up at $url (container $Name, SQLite plugin installed)." -ForegroundColor Green; return }
    } catch { }
    Start-Sleep -Seconds 2
}
throw "Grafana or the SQLite plugin did not come up at $url within 90 seconds. Check: docker logs $Name"
