param(
  [Parameter(Mandatory = $true)][ValidatePattern('^v\d+\.\d+\.\d+$')][string]$Version,
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit,
  [Parameter(Mandatory = $true)][ValidatePattern('^codex/[A-Za-z0-9._/-]+$')][string]$Branch,
  [Parameter(Mandatory = $true)][int]$PullRequest,
  [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$')][string]$ServerTarget,
  [Parameter(Mandatory = $true)][string]$SshIdentity,
  [switch]$PlanOnly
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root
$stages = @('local-gate','push-branch','github-pr-gate','immutable-tag','github-image','server-capacity-before-transfer','artifact-verify','server-backup-and-restore','candidate','production','post-acceptance')
if ($PlanOnly) { Write-Output ('oneClickPlan=' + ($stages -join ' -> ')); exit 0 }
if ((git rev-parse HEAD).Trim() -ne $Commit) { throw 'HEAD does not match approved commit' }
if (git diff --name-only HEAD) { throw 'tracked working tree must be clean' }
if (-not (Test-Path -LiteralPath $SshIdentity -PathType Leaf)) { throw 'SSH identity file missing' }

function Run([string]$File, [string[]]$Arguments) {
  & $File @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$File failed with exit code $LASTEXITCODE" }
}
function Assert-ServerCapacity {
  # Send only the reviewed shell functions over stdin, never a release package.
  # SSH failure or either capacity threshold failure stops before mkdir/scp.
  $capacityScript = (Get-Content -Raw -LiteralPath (Join-Path $root 'deployment/shared-host/scripts/common.sh')).Replace("`r", '') + "`ncapacity_gate`n"
  $capacityScript | & ssh -T -i $SshIdentity -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no $ServerTarget "tr -d '\r' | sh -s"
  if ($LASTEXITCODE -ne 0) { throw 'server capacity preflight failed; release transfer is blocked' }
}
Run npm.cmd @('ci')
Run npm.cmd @('run','lint')
$env:DATABASE_URL = 'postgresql://marketclaw_gate:marketclaw_gate_only@127.0.0.1:5432/marketclaw_gate'
Run npx.cmd @('prisma','validate')
Run npx.cmd @('prisma','generate')
Run node @('--test','scripts/datazone-protocol.test.js','scripts/current-conversation-p0.test.js','scripts/wecom-p0-release-scope.test.js','scripts/release-production.test.js')
Run npm.cmd @('run','test:wecom-sales-p0')
Run npm.cmd @('run','test:wecom-callback-protocol')
Run npm.cmd @('run','test:wecom-real-entry')
Run npm.cmd @('run','test:rc8-shared-host','--','--scope-version',$Version)
Run npx.cmd @('tsc','--noEmit')
$env:MARKETCLAW_RELEASE_TAG = $Version; $env:MARKETCLAW_BUILD_COMMIT = $Commit; $env:MARKETCLAW_RELEASE_BUILD_REQUIRED = 'true'
Run npm.cmd @('run','build')
Run node @('scripts/security-residue-scan.js')
Run npm.cmd @('audit','--omit=dev','--audit-level=high')

Run git @('push','origin',"HEAD:refs/heads/$Branch")
$prHead = $null
for ($attempt = 0; $attempt -lt 30 -and $prHead -ne $Commit; $attempt++) {
  Start-Sleep -Seconds 2
  $pr = gh pr view $PullRequest --json headRefName,headRefOid | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'unable to read pull request identity' }
  if ($pr.headRefName -ne $Branch) { throw 'pull request branch does not match approved branch' }
  $prHead = $pr.headRefOid
}
if ($prHead -ne $Commit) { throw 'pull request did not receive approved commit' }
Run gh @('workflow','run','v1-release-gate.yml','--ref',$Branch)
$gateRun = $null
for ($attempt = 0; $attempt -lt 60 -and -not $gateRun; $attempt++) {
  Start-Sleep -Seconds 5
  $gateItems = gh run list --workflow v1-release-gate.yml --branch $Branch --event workflow_dispatch --limit 10 --json databaseId,headSha,status,conclusion | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'unable to read release gate workflow' }
  $gateRun = $gateItems | Where-Object { $_.headSha -eq $Commit } | Select-Object -First 1
}
if (-not $gateRun) { throw 'release gate workflow did not start for approved commit' }
Run gh @('run','watch',[string]$gateRun.databaseId,'--exit-status')
if (git show-ref --verify --quiet "refs/tags/$Version") { throw 'release tag already exists locally' }
$remoteTag = git ls-remote --tags origin "refs/tags/$Version"
if ($LASTEXITCODE -ne 0) { throw 'unable to verify remote release tag' }
if ($remoteTag) { throw 'release tag already exists remotely' }
Run git @('tag','-a',$Version,$Commit,'-m',"MarketClaw $Version")
Run git @('push','origin',"refs/tags/$Version")

$run = $null
for ($attempt = 0; $attempt -lt 60 -and -not $run; $attempt++) {
  Start-Sleep -Seconds 5
  $items = gh run list --workflow release-image.yml --branch $Version --limit 5 --json databaseId,headSha,status,conclusion | ConvertFrom-Json
  $run = $items | Where-Object { $_.headSha -eq $Commit } | Select-Object -First 1
}
if (-not $run) { throw 'release image workflow did not start' }
Run gh @('run','watch',[string]$run.databaseId,'--exit-status')
Assert-ServerCapacity

$temporary = Join-Path ([System.IO.Path]::GetTempPath()) ("marketclaw-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temporary | Out-Null
try {
  Run gh @('run','download',[string]$run.databaseId,'--dir',$temporary)
  $metadata = Get-ChildItem -LiteralPath $temporary -Recurse -Filter release-build.json | Select-Object -Single
  $archive = Get-ChildItem -LiteralPath $temporary -Recurse -Filter '*.tar' | Select-Object -Single
  $checksum = Get-ChildItem -LiteralPath $temporary -Recurse -Filter '*.tar.sha256' | Select-Object -Single
  $identity = Get-Content -Raw -LiteralPath $metadata.FullName | ConvertFrom-Json
  if ($identity.releaseTag -ne $Version -or $identity.commitSHA -ne $Commit) { throw 'GitHub artifact identity mismatch' }
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $archive.FullName).Hash.ToLowerInvariant() -ne $identity.offlineArchiveSHA256) { throw 'offline artifact hash mismatch' }
  $short = $Commit.Substring(0,8); $remote = "/opt/marketclaw/release-artifacts/$($Version.Substring(1))-$short"
  Run ssh @('-T','-i',$SshIdentity,'-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no',$ServerTarget,"umask 077; test ! -e '$remote'; mkdir -p '$remote'")
  Assert-ServerCapacity
  foreach ($file in @($metadata.FullName,$archive.FullName,$checksum.FullName,(Join-Path $root 'deployment/shared-host/scripts/release-formal-slot.sh'),(Join-Path $root 'deployment/shared-host/scripts/common.sh'),(Join-Path $root 'scripts/prepare-release-model.cjs'),(Join-Path $root 'scripts/release-production-smoke.cjs'))) {
    Run scp @('-i',$SshIdentity,'-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no',$file,"${ServerTarget}:$remote/")
  }
  $remoteCommand = "MARKETCLAW_FORMAL_RELEASE_APPROVED=RELEASE_APPROVED_MARKETCLAW_ONLY MARKETCLAW_FORMAL_SLOT_PROFILE=/opt/marketclaw/release-runner/production.env sh '$remote/release-formal-slot.sh' '$Version' '$Commit' '$remote/$($metadata.Name)' '$remote/$($archive.Name)' '$remote/$($checksum.Name)' '$remote/release-production-smoke.cjs'"
  Run ssh @('-T','-i',$SshIdentity,'-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no',$ServerTarget,$remoteCommand)
} finally {
  if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
Write-Output "ONE_CLICK_RELEASE=PASS VERSION=$Version COMMIT=$Commit"
