<#
.SYNOPSIS
  Refreshes the Spyglass Coach Grafana dashboards: snapshot the app database, build, validate, upload.
.EXAMPLE
  .\Update-Grafana.ps1 -Credential (Get-Credential)  # full refresh
.EXAMPLE
  .\Update-Grafana.ps1 -SkipSnapshot -Credential (Get-Credential)  # rebuild/upload dashboards only
.EXAMPLE
  .\Update-Grafana.ps1 -DataOnly -CredentialPath 'C:\Secure\grafana.clixml'
  # Use a Windows-protected credential exported by the same user on this machine.
.EXAMPLE
  .\Update-Grafana.ps1 -WorkshopClient 'Approved client'
  # Opt-in workshop drafts after successful refresh; default behavior exports no reports.
.EXAMPLE
  .\Update-Grafana.ps1 -WorkshopClient 'Approved client' -WorkshopEngagement '1' -WorkshopAssessment '2'
  # Reuse selected recorded SAW/VRM inputs; requires rebuilt context-aware dashboard definitions.
#>
[CmdletBinding()]
param(
    [string]$SourceDb = 'C:\ProgramData\SpyglassSecurityReports\reports.db',
    [string]$GrafanaUrl = 'http://127.0.0.1:3300',
    [pscredential]$Credential,
    [string]$CredentialPath = '',
    [switch]$SkipSnapshot,
    [switch]$SkipValidate,
    [string]$Section = '',
    [switch]$DataOnly,
    [int]$KeepSnapshots = 2,
    [string]$WorkshopClient = '',
    [string]$WorkshopEngagement = 'All',
    [string]$WorkshopAssessment = 'All'
)
$ErrorActionPreference = 'Stop'
if ($WorkshopClient -and $Section) { throw 'Workshop export requires a full dashboard refresh or a data-only refresh.' }
foreach ($context in @($WorkshopEngagement, $WorkshopAssessment)) {
    if ($context -cne 'All' -and $context -notmatch '^[0-9]+$') { throw 'Workshop context must be All or a numeric recorded ID.' }
}
if (($WorkshopEngagement -cne 'All' -or $WorkshopAssessment -cne 'All') -and -not $WorkshopClient) {
    throw 'Selected workshop context requires an explicit WorkshopClient.'
}
if ($Credential -and $CredentialPath) { throw 'Specify either Credential or CredentialPath, not both.' }
if ($CredentialPath) {
    if ($env:OS -ne 'Windows_NT') { throw 'CredentialPath requires a Windows-protected credential file.' }
    if ([IO.Path]::GetExtension($CredentialPath) -ine '.clixml') { throw 'CredentialPath must be a .clixml credential file.' }
    $importedCredential = Import-Clixml -LiteralPath $CredentialPath
    if ($importedCredential -isnot [pscredential]) { throw 'CredentialPath does not contain a valid credential.' }
    $Credential = $importedCredential
}
if (-not $Credential) {
    if ($DataOnly) { throw 'Data-only refresh requires an explicit Credential or protected CredentialPath.' }
    $Credential = Get-Credential -Message 'Enter Grafana credentials for the selected instance.'
    if (-not $Credential) { throw 'Grafana credentials are required.' }
}
Set-Location -LiteralPath $PSScriptRoot
$env:PYTHONIOENCODING = 'utf-8'
if ($DataOnly) { Start-Transcript -Path (Join-Path $PSScriptRoot 'tools\scheduled-refresh.log') -Append | Out-Null }
$data = Join-Path $PSScriptRoot 'data'
$outDir = if ($Section) { "out-$Section" } else { 'out' }
New-Item -ItemType Directory -Force -Path $data | Out-Null
if ($Section) { $SkipSnapshot = $true }

if (-not $SkipSnapshot) {
    $name = 'spyglass-{0:yyyyMMdd-HHmmss}.db' -f (Get-Date)
    Write-Host "1/4 Snapshotting $SourceDb -> data\$name" -ForegroundColor Cyan
    python -u tools\build_snapshot.py --source $SourceDb --out (Join-Path $data $name)
    if ($LASTEXITCODE) { throw 'Snapshot failed.' }
}
$current = Get-ChildItem $data -Filter 'spyglass-*.db' | Sort-Object Name -Descending | Select-Object -First 1
if (-not $current) { throw 'No snapshot in data\. Run without -SkipSnapshot.' }

if (-not $DataOnly) {
Write-Host '2/4 Building dashboards' -ForegroundColor Cyan
if ($Section) { node build.cjs --section $Section --out $outDir } else { node build.cjs }
if ($LASTEXITCODE) { throw 'build.cjs failed.' }

if (-not $SkipValidate) {
    Write-Host "3/4 Validating every query against $($current.Name)" -ForegroundColor Cyan
    python tools\validate.py --db $current.FullName --out $outDir | Select-String -Pattern '^(FAIL|\s+X)|queries,' | ForEach-Object { $_.Line }
    if ($LASTEXITCODE) { throw 'Query validation failed (see FAIL lines above).' }
}
}

Write-Host "4/4 Uploading to $GrafanaUrl" -ForegroundColor Cyan
$pair = '{0}:{1}' -f $Credential.UserName, $Credential.GetNetworkCredential().Password
$h = @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($pair)) }
function Api($method, $path, $body) {
    $params = @{ Uri = "$GrafanaUrl$path"; Method = $method; Headers = $h }
    if ($null -ne $body) { $params.ContentType = 'application/json; charset=utf-8'; $params.Body = ($body | ConvertTo-Json -Depth 100 -Compress) }
    Invoke-RestMethod @params
}
try { Invoke-RestMethod "$GrafanaUrl/api/health" | Out-Null } catch {
    if (-not $DataOnly) { throw "Grafana is not reachable at $GrafanaUrl. Run .\Start-Grafana.ps1" }
    # Scheduled run: the snapshot and change history are already saved; try to start Grafana, else repoint next time.
    try { & (Join-Path $PSScriptRoot 'Start-Grafana.ps1') } catch {
        Write-Warning "Grafana unavailable ($($_.Exception.Message)). Snapshot $($current.Name) and history were saved; the datasource will be repointed on the next run."
        Stop-Transcript | Out-Null; return
    }
}

# The container mounts data\ at /var/lib/spyglass; point the datasource at the newest snapshot file.
$ds = @{ name = 'Spyglass SQLite'; uid = 'spyglass-sqlite'; type = 'frser-sqlite-datasource'; access = 'proxy'; isDefault = $false
    jsonData = @{ path = "/var/lib/spyglass/$($current.Name)"; pathPrefix = 'file:'; pathOptions = 'mode=ro' } }
$existing = try { Api Get '/api/datasources/uid/spyglass-sqlite' $null } catch { $null }
if ($existing) { Api Put "/api/datasources/uid/spyglass-sqlite" $ds | Out-Null } else { Api Post '/api/datasources' $ds | Out-Null }

if (-not $DataOnly) {
$sections = Get-Content specs\sections.json -Raw | ConvertFrom-Json
foreach ($s in $sections) {
    $uid = "sg-folder-$($s.key)"
    $f = try { Api Get "/api/folders/$uid" $null } catch { $null }
    if (-not $f) { Api Post '/api/folders' @{ uid = $uid; title = "Spyglass - $($s.title)" } | Out-Null }
}
$homeFolder = try { Api Get '/api/folders/sg-folder-home' $null } catch { $null }
if (-not $homeFolder) { Api Post '/api/folders' @{ uid = 'sg-folder-home'; title = 'Spyglass Coach' } | Out-Null }

$index = Get-Content "$outDir\_index.json" -Raw | ConvertFrom-Json
$ok = 0
foreach ($uid in @($index.uid) + @('sg-home') | Select-Object -Unique) {
    if ($Section -and $uid -eq 'sg-home') { continue }
    $db = Get-Content (Join-Path $outDir "$uid.json") -Raw | ConvertFrom-Json
    $entry = $index | Where-Object uid -EQ $db.uid
    $folder = if ($entry) { "sg-folder-$($entry.section)" } else { 'sg-folder-home' }
    $r = Api Post '/api/dashboards/db' @{ dashboard = $db; folderUid = $folder; overwrite = $true; message = 'Update-Grafana.ps1' }
    if ($r.status -eq 'success') { $ok++ } else { throw "$($db.uid): dashboard upload returned $($r.status)" }
}
Write-Host "  uploaded $ok dashboards" -ForegroundColor Green
}

if ($WorkshopClient) {
    Write-Host 'Generating authorized workshop evidence drafts' -ForegroundColor Cyan
    $exportArgs = @('tools\export_workshop.cjs', '--client', $WorkshopClient, '--dashboards', $outDir)
    if ($WorkshopEngagement -cne 'All') { $exportArgs += @('--engagement', $WorkshopEngagement) }
    if ($WorkshopAssessment -cne 'All') { $exportArgs += @('--assessment', $WorkshopAssessment) }
    node @exportArgs
    if ($LASTEXITCODE) { throw 'Workshop export failed; check each workshop latest pointer before delivery. Publication is atomic per pack, not across packs.' }
}

# Old snapshots: keep the newest few; files still open in Grafana are skipped and retried next run.
if (-not $Section) {
Get-ChildItem $data -Filter 'spyglass-*.db' | Sort-Object Name -Descending | Select-Object -Skip $KeepSnapshots |
    ForEach-Object { Remove-Item $_.FullName -ErrorAction SilentlyContinue }
}
Write-Host "Done. Open $GrafanaUrl/d/sg-home" -ForegroundColor Green
if ($DataOnly) { Stop-Transcript | Out-Null }
