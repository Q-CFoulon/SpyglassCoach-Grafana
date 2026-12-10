const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const A = require("./workshop_artifacts.cjs");
const scheduler = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
$ErrorActionPreference = 'Stop'
# Scheduler commands are mocked in this child process; no tasks or services are changed.
function Get-Command { param($Name) [pscustomobject]@{ Source = 'C:\\Fictional\\pwsh.exe' } }
function Write-Host {}
function New-ScheduledTaskAction { param($Execute, $Argument, $WorkingDirectory) [pscustomobject]@{ Arguments = $Argument } }
function New-ScheduledTaskTrigger {}
function New-ScheduledTaskSettingsSet {}
function Register-ScheduledTask { param($TaskName, $Action, $Trigger, $Settings, $Description, [switch]$Force) $global:Captured = $Action.Arguments; $global:Registrations++ }
function Unregister-ScheduledTask { $global:Removed++ }
function Get-ScheduledTask {}
function Get-ScheduledTaskInfo { [pscustomobject]@{ NextRunTime = 'synthetic' } }
function Resolve-Path {
    param($LiteralPath)
    if ($LiteralPath -eq 'C:\\Fictional\\missing.clixml') { throw 'Fictional credential file is missing.' }
    [pscustomobject]@{ ProviderPath = $LiteralPath; Provider = [pscustomobject]@{ Name = 'FileSystem' } }
}
function Test-Path { param($LiteralPath, $PathType) $true }
function Import-Clixml {
    param($LiteralPath)
    if ($LiteralPath -eq 'C:\\Fictional\\invalid.clixml') { return 'not a credential' }
    [pscredential]::new('synthetic-only', [Security.SecureString]::new())
}
$register = Join-Path $env:SPYGLASS_TEST_WORKSPACE 'Register-ScheduledRefresh.ps1'
$credentialFile = 'C:\\Fictional\\Grafana Credential.clixml'
$global:Registrations = 0
try { & $register; throw 'Expected a required credential path.' } catch {
    if ($_.Exception.Message -notmatch 'protected CredentialPath') { throw }
}
try { & $register -CredentialPath 'C:\\Fictional\\invalid.clixml'; throw 'Expected a rejected credential file.' } catch {
    if ($_.Exception.Message -notmatch 'valid credential') { throw }
}
try { & $register -CredentialPath 'C:\\Fictional\\missing.clixml'; throw 'Expected a missing credential file.' } catch {
    if ($_.Exception.Message -notmatch 'credential file is missing') { throw }
}
if ($global:Registrations -ne 0) { throw 'Invalid credentials must not register a task.' }
& $register -Remove
if ($global:Removed -ne 1) { throw 'Removing a task must not require a credential.' }
& $register -CredentialPath $credentialFile
if (-not $global:Captured.EndsWith(' -DataOnly -CredentialPath "C:\\Fictional\\Grafana Credential.clixml"') -or
    $global:Captured -match '-WorkshopClient') { throw 'Default scheduling must forward only the protected credential path.' }
& $register -CredentialPath $credentialFile -WorkshopClient 'Fictional Sample'
if (-not $global:Captured.EndsWith(' -WorkshopClient "Fictional Sample"')) { throw 'Explicit client arguments must retain spaces.' }
& $register -CredentialPath $credentialFile -WorkshopClient 'Fictional\\'
if (-not $global:Captured.EndsWith(' -WorkshopClient "Fictional\\\\"')) { throw 'Trailing client backslashes must be quoted correctly.' }
& $register -CredentialPath $credentialFile -WorkshopClient 'Fictional Sample' -WorkshopEngagement '1' -WorkshopAssessment '2'
if (-not $global:Captured.EndsWith(' -WorkshopClient "Fictional Sample" -WorkshopEngagement "1" -WorkshopAssessment "2"')) { throw 'Selected workshop contexts must reach the scheduled refresh.' }
$before = $global:Registrations
try { & $register -CredentialPath $credentialFile -WorkshopClient 'Invalid"argument'; throw 'Expected rejected client argument.' } catch {
    if ($_.Exception.Message -notmatch 'double quotes or line breaks') { throw }
}
if ($global:Registrations -ne $before) { throw 'Invalid arguments must not register a job.' }
foreach ($script in @($register, (Join-Path $env:SPYGLASS_TEST_WORKSPACE 'Update-Grafana.ps1'))) {
    try { & $script -WorkshopEngagement '1'; throw 'Expected rejected unowned context.' } catch {
        if ($_.Exception.Message -notmatch 'explicit WorkshopClient') { throw }
    }
    try { & $script -WorkshopClient 'Fictional' -WorkshopAssessment '2" -OtherArgument'; throw 'Expected rejected context argument.' } catch {
        if ($_.Exception.Message -notmatch 'numeric recorded ID') { throw }
    }
}
if ($global:Registrations -ne $before) { throw 'Invalid context must not register a job.' }
try { & (Join-Path $env:SPYGLASS_TEST_WORKSPACE 'Update-Grafana.ps1') -Section 'vuln' -WorkshopClient 'Fictional'; throw 'Expected rejected partial refresh.' } catch {
    if ($_.Exception.Message -notmatch 'full dashboard refresh') { throw }
}
function Set-Location {}
function Start-Transcript {}
function Stop-Transcript {}
function New-Item {}
function Get-ChildItem { [pscustomobject]@{ Name = 'spyglass-20261123-000000.db'; FullName = 'C:\\Fictional\\snapshot.db' } }
function Invoke-RestMethod { [pscustomobject]@{ status = 'success' } }
function node { $global:CapturedExport = @($args); $global:LASTEXITCODE = 0 }
$update = Join-Path $env:SPYGLASS_TEST_WORKSPACE 'Update-Grafana.ps1'
$credential = [pscredential]::new('synthetic-only', [Security.SecureString]::new())
try { & $update -SkipSnapshot -DataOnly; throw 'Expected a required credential.' } catch {
    if ($_.Exception.Message -notmatch 'explicit Credential or protected CredentialPath') { throw }
}
try { & $update -SkipSnapshot -DataOnly -Credential $credential -CredentialPath $credentialFile; throw 'Expected conflicting credentials to fail.' } catch {
    if ($_.Exception.Message -notmatch 'either Credential or CredentialPath') { throw }
}
try { & $update -SkipSnapshot -DataOnly -CredentialPath 'C:\\Fictional\\invalid.clixml'; throw 'Expected an invalid credential file to fail.' } catch {
    if ($_.Exception.Message -notmatch 'valid credential') { throw }
}
& $update -SkipSnapshot -DataOnly -Credential $credential -WorkshopClient 'Fictional Sample' -WorkshopEngagement '1' -WorkshopAssessment '2'
$expected = @('tools\\export_workshop.cjs', '--client', 'Fictional Sample', '--dashboards', 'out', '--engagement', '1', '--assessment', '2')
if (($global:CapturedExport -join '|') -cne ($expected -join '|')) { throw 'Refresh must pass literal owned contexts to the exporter.' }
& $update -SkipSnapshot -DataOnly -CredentialPath $credentialFile -WorkshopClient 'Fictional Sample'
if ($global:CapturedExport -contains '--engagement' -or $global:CapturedExport -contains '--assessment') { throw 'All contexts must preserve existing exporter defaults.' }
$global:CapturedExport = $null
& $update -SkipSnapshot -DataOnly -Credential $credential
if ($null -ne $global:CapturedExport) { throw 'Refresh without explicit client must not export reports.' }
Write-Output 'Mocked scheduling/refresh checks passed: protected credential forwarding, no default exports and invalid/partial-refresh rejection.'
`], { encoding: "utf8", env: { ...process.env, SPYGLASS_TEST_WORKSPACE: path.join(__dirname, "..") } });
assert.equal(scheduler.status, 0, scheduler.stderr || scheduler.error?.message);
console.log(scheduler.stdout.trim());
const hash = text => crypto.createHash("sha256").update(text).digest("hex");
const fixture = {
  client: "Fictional sample organization", workshop: "saw", snapshotBuiltAt: "2026-11-23T00:00:00Z",
  snapshotSha256: hash("synthetic snapshot"), variables: { machinegroup: "All" },
  sourceDashboard: "http://127.0.0.1:3300/d/sg-saw-evidence-pack?var-client=Fictional&var-machinegroup=All",
  reviewStatus: "Evidence draft - coach approval required", limitations: ["SYNTHETIC DEMONSTRATION - no customer records", "Abbreviated slide preview; use complete companion evidence."],
  evidence: [{ panelId: 1, title: "Demonstration evidence <safe>", description: "Synthetic facts, not a customer assessment.",
    rowCount: 2, potentiallyTruncated: false, rows: [{ Metric: "<script>alert(1)</script>", Value: "=1+1" }, { Metric: "Coverage", Value: null }] }]
};
assert.equal(A.csv([{ value: "=1+1" }]), '"value"\r\n"\'=1+1"\r\n');
assert.match(A.csv([{ value: "  =1+1" }]), /"'  =1\+1"/);
assert.match(A.csv([{ value: 'a,"b"\nnext' }]), /"a,""b""\nnext"/);
const html = A.html(fixture);
assert.ok(!html.includes("<script>"));
assert.ok(html.includes("&lt;script&gt;"));
const deck = A.powerpoint(fixture);
assert.deepEqual(deck, A.powerpoint(fixture), "Repeated deck rendering must be reproducible");
assert.throws(() => A.powerpoint({ ...fixture, evidence: [{ ...fixture.evidence[0], rowCount: 3 }] }), /row count/);
assert.throws(() => A.powerpoint({ ...fixture, client: "Invalid\u0000name" }), /control character/);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "spyglass-workshop-test-"));
const assets = { "evidence.json": JSON.stringify(fixture), "briefing.html": html, "workshop-draft.pptx": deck, "panel-1.csv": A.csv(fixture.evidence[0].rows) };
const versions = [];
try {
  const protectedCredential = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
$ErrorActionPreference = 'Stop'
$file = $env:SPYGLASS_CREDENTIAL_FIXTURE
try {
    $bytes = New-Object byte[] 24
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($bytes) } finally { $random.Dispose() }
    $password = [Convert]::ToBase64String($bytes)
    $secure = [Security.SecureString]::new()
    foreach ($character in $password.ToCharArray()) { $secure.AppendChar($character) }
    $secure.MakeReadOnly()
    [pscredential]::new('synthetic-only', $secure) | Export-Clixml -LiteralPath $file
    if ((Get-Content -LiteralPath $file -Raw).Contains($password)) { throw 'Credential file contains plaintext.' }
    $restored = Import-Clixml -LiteralPath $file
    if ($restored -isnot [pscredential] -or $restored.GetNetworkCredential().Password -cne $password) {
        throw 'Protected credential round-trip failed.'
    }
    $pwshExecutable = (Get-Command pwsh -ErrorAction Stop).Source
    & $pwshExecutable -NoProfile -NonInteractive -Command '$c = Import-Clixml -LiteralPath $env:SPYGLASS_CREDENTIAL_FIXTURE; if ($c -isnot [pscredential] -or $c.GetNetworkCredential().Password.Length -eq 0) { throw "Credential is unavailable to PowerShell 7." }'
    if ($LASTEXITCODE -ne 0) { throw 'Scheduled PowerShell could not import the protected credential.' }
    function Get-Command { [pscustomobject]@{ Source = 'C:\\Fictional\\pwsh.exe' } }
    function New-ScheduledTaskAction { param($Execute, $Argument, $WorkingDirectory) [pscustomobject]@{ Arguments = $Argument } }
    function New-ScheduledTaskTrigger {}
    function New-ScheduledTaskSettingsSet {}
    function Register-ScheduledTask { param($TaskName, $Action, $Trigger, $Settings, $Description, [switch]$Force) $global:Captured = $Action.Arguments }
    function Get-ScheduledTask {}
    function Get-ScheduledTaskInfo { [pscustomobject]@{ NextRunTime = 'synthetic' } }
    function Write-Host {}
    & (Join-Path $env:SPYGLASS_TEST_WORKSPACE 'Register-ScheduledRefresh.ps1') -CredentialPath $file
    if (-not $global:Captured.Contains($file) -or $global:Captured.Contains($password)) {
        throw 'Scheduled arguments must contain the credential path, not its password.'
    }
    function Set-Location {}
    function Start-Transcript {}
    function Stop-Transcript {}
    function New-Item {}
    function Get-ChildItem { [pscustomobject]@{ Name = 'spyglass-20261123-000000.db'; FullName = 'C:\\Fictional\\snapshot.db' } }
    function Invoke-RestMethod {
        param($Uri, $Method, $Headers, $ContentType, $Body)
        if ($Headers) {
            $encoded = $Headers.Authorization.Substring(6)
            $pair = [Text.Encoding]::ASCII.GetString([Convert]::FromBase64String($encoded))
            if ($pair -cne "synthetic-only:$password") { throw 'Refresh did not use the protected credential.' }
            $global:AuthenticatedRequests++
        }
        [pscustomobject]@{ status = 'success' }
    }
    & (Join-Path $env:SPYGLASS_TEST_WORKSPACE 'Update-Grafana.ps1') -SkipSnapshot -DataOnly -CredentialPath $file
    if ($global:AuthenticatedRequests -lt 1) { throw 'No authenticated refresh request was observed.' }
    Write-Output 'Windows-protected fictional credential import and forwarding passed.'
} finally {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
}
`], { encoding: "utf8", env: { ...process.env, SPYGLASS_CREDENTIAL_FIXTURE: path.join(root, "credential.clixml"),
    SPYGLASS_TEST_WORKSPACE: path.join(__dirname, "..") } });
  assert.equal(protectedCredential.status, 0, protectedCredential.stderr || protectedCredential.error?.message);
  console.log(protectedCredential.stdout.trim());
  const first = A.publish(root, fixture, assets);
  versions.push(first);
  assert.equal(A.publish(root, fixture, assets), first);
  const nextFixture = { ...fixture, snapshotBuiltAt: "2026-11-24T00:00:00Z" };
  const second = A.publish(root, nextFixture, { ...assets, "evidence.json": JSON.stringify(nextFixture) });
  versions.push(second);
  assert.notEqual(first, second);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "latest.json"))).version, path.basename(second));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, "latest.json"))).variables, nextFixture.variables,
    "Published pointer must declare the scope of the selected evidence version");
  assert.equal(fs.readFileSync(path.join(first, "evidence.json"), "utf8"), JSON.stringify(fixture));
  const pointer = fs.readFileSync(path.join(root, "latest.json"), "utf8");
  const write = fs.writeFileSync;
  try {
    fs.writeFileSync = function(file, ...args) {
      if (path.dirname(file).startsWith(path.join(root, ".staging-")) && path.basename(file) === "briefing.html")
        throw new Error("Synthetic staging failure");
      return write.call(this, file, ...args);
    };
    assert.throws(() => A.publish(root, fixture, { ...assets, "evidence.json": "changed" }), /Synthetic staging failure/);
  } finally { fs.writeFileSync = write; }
  assert.equal(fs.readFileSync(path.join(root, "latest.json"), "utf8"), pointer);
  assert.ok(!fs.readdirSync(root).some(name => name.startsWith(".staging-")));
  const rename = fs.renameSync;
  try {
    fs.renameSync = function(source, destination) {
      if (destination === path.join(root, "latest.json")) throw new Error("Synthetic pointer failure");
      return rename.call(this, source, destination);
    };
    assert.throws(() => A.publish(root, nextFixture, { ...assets, "evidence.json": JSON.stringify(nextFixture) }), /Synthetic pointer failure/);
  } finally { fs.renameSync = rename; }
  assert.equal(fs.readFileSync(path.join(root, "latest.json"), "utf8"), pointer);
  assert.ok(!fs.readdirSync(root).some(name => name.startsWith(".latest-")));
  assert.throws(() => A.publish(root, fixture, { "../escape.json": "{}" }), /filename/);
  assert.equal(fs.readFileSync(path.join(root, "latest.json"), "utf8"), pointer);
  const reader = spawnSync("python", ["-c", `
import sys, zipfile, posixpath, importlib.util
from xml.etree import ElementTree as ET
with zipfile.ZipFile(sys.argv[1]) as package:
    assert package.testzip() is None
    names = set(package.namelist())
    documents = {name: ET.fromstring(package.read(name)) for name in names}
    for name, document in documents.items():
        if not name.endswith(".rels"):
            continue
        source_dir = "" if name == "_rels/.rels" else posixpath.dirname(posixpath.dirname(name))
        for relationship in document:
            if relationship.get("TargetMode") == "External":
                continue
            target = posixpath.normpath(posixpath.join(source_dir, relationship.get("Target")))
            assert target in names, (name, target)
    presentation = documents["ppt/presentation.xml"]
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main"}
    assert len(presentation.find("p:sldIdLst", ns)) == 2
    assert "Fictional sample organization" in package.read("ppt/slides/slide1.xml").decode()
print("PPTX ZIP integrity, XML parsing and package relationship checks passed.")
if importlib.util.find_spec("pptx") is not None:
    from pptx import Presentation
    presentation = Presentation(sys.argv[1])
    assert len(presentation.slides) == 2
    assert any("Fictional sample organization" in shape.text for shape in presentation.slides[0].shapes if shape.has_text_frame)
    print("Existing python-pptx reader opened the presentation successfully; Office rendering is not certified.")
else:
    print("No installed presentation reader; Office opening/rendering remains unverified.")
`, path.join(first, "workshop-draft.pptx")], { encoding: "utf8" });
  assert.equal(reader.status, 0, reader.stderr || reader.error?.message);
  console.log(reader.stdout.trim());
  fs.writeFileSync(path.join(first, "panel-1.csv"), "tampered");
  assert.throws(() => A.publish(root, fixture, assets), /artifact mismatch/);
  assert.equal(fs.readFileSync(path.join(root, "latest.json"), "utf8"), pointer);
  console.log("Workshop checks passed: CSV/HTML escaping, deterministic draft PPTX, immutable versions, atomic latest pointer and tamper detection.");
} finally {
  for (const folder of versions) {
    for (const name of [...Object.keys(assets), "manifest.json"]) fs.unlinkSync(path.join(folder, name));
    fs.rmdirSync(folder);
  }
  if (fs.existsSync(path.join(root, "latest.json"))) fs.unlinkSync(path.join(root, "latest.json"));
  fs.rmdirSync(root);
}
