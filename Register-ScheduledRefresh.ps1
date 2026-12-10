<#
.SYNOPSIS
  Registers (or removes) the daily Spyglass Grafana data refresh: snapshot + change history + datasource repoint.
.EXAMPLE
  .\Register-ScheduledRefresh.ps1 -CredentialPath 'C:\Secure\grafana.clixml'  # daily at 06:30
.EXAMPLE
  .\Register-ScheduledRefresh.ps1 -Remove
.EXAMPLE
  .\Register-ScheduledRefresh.ps1 -CredentialPath 'C:\Secure\grafana.clixml' -WorkshopClient 'Approved client' -TaskName 'Spyglass approved client refresh'
  # Opt-in workshop drafts; use only after authorizing this client's local exports.
.EXAMPLE
  .\Register-ScheduledRefresh.ps1 -CredentialPath 'C:\Secure\grafana.clixml' -WorkshopClient 'Approved client' -WorkshopEngagement '1' -WorkshopAssessment '2' -TaskName 'Spyglass selected workshop refresh'
#>
[CmdletBinding()]
param([string]$At = '06:30', [string]$TaskName = 'Spyglass Grafana daily refresh', [switch]$Remove,
    [string]$CredentialPath = '', [string]$WorkshopClient = '', [string]$WorkshopEngagement = 'All', [string]$WorkshopAssessment = 'All')
$ErrorActionPreference = 'Stop'
if ($Remove) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false; Write-Host "Removed '$TaskName'."; return }
foreach ($context in @($WorkshopEngagement, $WorkshopAssessment)) {
    if ($context -cne 'All' -and $context -notmatch '^[0-9]+$') { throw 'Workshop context must be All or a numeric recorded ID.' }
}
if (($WorkshopEngagement -cne 'All' -or $WorkshopAssessment -cne 'All') -and -not $WorkshopClient) {
    throw 'Selected workshop context requires an explicit WorkshopClient.'
}
if (-not $CredentialPath) { throw 'Scheduled refresh requires a protected CredentialPath.' }
if ($CredentialPath -match '["\r\n]') { throw 'Credential path cannot contain double quotes or line breaks.' }
if ($env:OS -ne 'Windows_NT') { throw 'CredentialPath requires a Windows-protected credential file.' }
if ([IO.Path]::GetExtension($CredentialPath) -ine '.clixml') { throw 'CredentialPath must be a .clixml credential file.' }
$resolvedCredential = Resolve-Path -LiteralPath $CredentialPath
if ($resolvedCredential.Provider.Name -ne 'FileSystem' -or -not (Test-Path -LiteralPath $resolvedCredential.ProviderPath -PathType Leaf)) {
    throw 'CredentialPath must refer to a credential file in the filesystem.'
}
$CredentialPath = $resolvedCredential.ProviderPath
$importedCredential = Import-Clixml -LiteralPath $CredentialPath
if ($importedCredential -isnot [pscredential]) { throw 'CredentialPath does not contain a valid credential.' }
$pwsh = (Get-Command pwsh).Source
$script = Join-Path $PSScriptRoot 'Update-Grafana.ps1'
if ($WorkshopClient -match '["\r\n]') { throw 'Workshop client names cannot contain double quotes or line breaks in scheduled arguments.' }
$quotedCredentialPath = $CredentialPath -replace '(\\+)$', '$1$1'
$arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$script`" -DataOnly -CredentialPath `"$quotedCredentialPath`""
if ($WorkshopClient) {
    $quotedClient = $WorkshopClient -replace '(\\+)$', '$1$1'
    $arguments += " -WorkshopClient `"$quotedClient`""
}
if ($WorkshopEngagement -cne 'All') { $arguments += " -WorkshopEngagement `"$WorkshopEngagement`"" }
if ($WorkshopAssessment -cne 'All') { $arguments += " -WorkshopAssessment `"$WorkshopAssessment`"" }
$action = New-ScheduledTaskAction -Execute $pwsh -Argument $arguments -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# Runs as the signed-in user (needs Docker Desktop + read access to reports.db); catches up if the PC was off at 06:30.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
    -Description 'Snapshots the Spyglass Coach database for Grafana and records item-level change history.' -Force | Out-Null
$t = Get-ScheduledTask -TaskName $TaskName
Write-Host "Registered '$TaskName' daily at $At (next run: $((Get-ScheduledTaskInfo -TaskName $TaskName).NextRunTime)). Log: tools\scheduled-refresh.log" -ForegroundColor Green
