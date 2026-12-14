param(
  [Parameter(Mandatory = $true)][ValidatePattern('^v\d+\.\d+\.\d+$')][string]$Version,
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit,
  [Parameter(Mandatory = $true)][ValidatePattern('^sha256:[0-9a-f]{64}$')][string]$ImageDigest,
  [Parameter(Mandatory = $true)][string]$MetadataPath,
  [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$')][string]$ServerTarget,
  [Parameter(Mandatory = $true)][string]$SshIdentity,
  [ValidateSet('Registry','Offline')][string]$ImageSource = 'Registry',
  [string]$ArchivePath,
  [switch]$ApproveDeployment,
  [string]$CapacityExceptionPath,
  [ValidateSet('DEFAULT','NO_DATABASE_MIGRATION')][string]$ReleaseMode = 'DEFAULT',
  [ValidatePattern('^(/[A-Za-z0-9_][A-Za-z0-9_.-]*)+$')][string]$ConfigSnapshotRoot,
  [switch]$PlanOnly
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root
$stages = @('fixed-artifact-identity','server-capacity-before-transfer','artifact-acquire','server-backup-and-restore','candidate','production','technical-acceptance','owner-business-acceptance')
$modePrefix = ''
$zeroMigrationCandidate = '315b7bd1abd445867deaf01e9297b63414bea6e9'
if ($Commit -ceq $zeroMigrationCandidate -and $ReleaseMode -ne 'NO_DATABASE_MIGRATION') {
  throw 'the approved V2 application commit requires zero-migration mode'
}
if ($ReleaseMode -eq 'NO_DATABASE_MIGRATION') {
  if ($Commit -cne $zeroMigrationCandidate) { throw 'zero-migration mode requires the approved V2 application commit' }
  if (-not $ConfigSnapshotRoot) { throw 'an approved external configuration snapshot root is required' }
  $modePrefix = "RELEASE_MODE=NO_DATABASE_MIGRATION MARKETCLAW_CONFIG_SNAPSHOT_ROOT='$ConfigSnapshotRoot' "
  $stages = @('fixed-artifact-identity','server-capacity-before-transfer','pinned-baseline-prisma-and-ledger','server-backup-and-restore-without-migration','artifact-acquire-and-candidate-prisma','isolated-ledger-and-external-config-snapshot','candidate','production','technical-acceptance-and-ledger','owner-business-acceptance')
} elseif ($ConfigSnapshotRoot) {
  throw 'the external snapshot root is only accepted in zero-migration mode'
}
if ($PlanOnly) { Write-Output ('oneClickPlan=' + ($stages -join ' -> ')); exit 0 }
# Consume an already delivered artifact. Never push, tag or build.
function Run([string]$File, [string[]]$Arguments) {
  & $File @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$File failed with exit code $LASTEXITCODE" }
}
function Assert-ServerCapacity {
  if ($CapacityExceptionPath) {
    $exceptionScript = Join-Path $root 'scripts/release-capacity-exception.cjs'
    if ($Version -eq 'v1.4.39') {
      if ($ImageSource -ne 'Offline') { throw 'measured pilot requires the fixed offline archive' }
      $approval = [Convert]::ToBase64String([IO.File]::ReadAllBytes($CapacityExceptionPath))
      $probe = (Get-Content -LiteralPath $exceptionScript -Raw).Replace([string][char]13, '') +
        [char]10 + "main(['preflight','$Version','$Commit','$ImageDigest','$approval']).catch(reportFailure);" + [char]10
      $probe | & ssh @sshOptions $ServerTarget 'node -'
      if ($LASTEXITCODE -ne 0) { throw 'measured pilot capacity preflight failed; release transfer is blocked' }
    } else {
      Run node @($exceptionScript,'validate',$CapacityExceptionPath,$Version,$Commit,$ImageDigest)
    }
    return
  }
  $capacityScript = (Get-Content -Raw -LiteralPath (Join-Path $root 'deployment/shared-host/scripts/common.sh')).Replace([string][char]13, '') + [char]10 + 'capacity_gate' + [char]10
  $capacityScript | & ssh -T -i $SshIdentity -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no $ServerTarget "tr -d '\r' | sh -s"
  if ($LASTEXITCODE -ne 0) { throw 'server capacity preflight failed; release transfer is blocked' }
}
# End reusable capacity preflight.
if (-not (Test-Path -LiteralPath $SshIdentity -PathType Leaf)) { throw 'SSH identity file missing' }
if (-not (Test-Path -LiteralPath $MetadataPath -PathType Leaf)) { throw 'release metadata missing' }
$identity = Get-Content -Raw -LiteralPath $MetadataPath | ConvertFrom-Json
$immutable = "ghcr.io/yinuocheng123-cloud/marketclaw@$ImageDigest"
if ($identity.releaseTag -ne $Version -or $identity.commitSHA -ne $Commit -or
    $identity.imageDigest -ne $ImageDigest -or $identity.immutableImage -ne $immutable -or
    $identity.imageTag -ne "ghcr.io/yinuocheng123-cloud/marketclaw:$Version") { throw 'delivered artifact identity mismatch' }
# Preserve the reviewed-runner working-tree check, without requiring the runner
# revision to equal the already delivered application image revision.
$trackedChanges = git diff --name-only HEAD
if ($LASTEXITCODE -ne 0 -or $trackedChanges) { throw 'tracked release working tree must be clean' }
$short = $Commit.Substring(0,8)
$remote = "/opt/marketclaw/release-artifacts/$($Version.Substring(1))-$short"
$sshOptions = @('-T','-i',$SshIdentity,'-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no')
$scpOptions = @('-i',$SshIdentity,'-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no')
if (-not $ApproveDeployment) { throw 'explicit deployment approval for this fixed artifact is required' }
if ($ImageSource -eq 'Offline') {
  if (-not (Test-Path -LiteralPath $ArchivePath -PathType Leaf)) { throw 'approved offline archive missing' }
  if ($identity.offlineArchiveSHA256 -notmatch '^[0-9a-f]{64}$' -or
      (Get-FileHash -Algorithm SHA256 -LiteralPath $ArchivePath).Hash.ToLowerInvariant() -ne $identity.offlineArchiveSHA256) { throw 'offline artifact hash mismatch' }
}
Assert-ServerCapacity
$temporary = Join-Path ([System.IO.Path]::GetTempPath()) ("marketclaw-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temporary | Out-Null
try {
  Copy-Item -LiteralPath $MetadataPath -Destination (Join-Path $temporary 'release-build.json')
  $files = @((Join-Path $temporary 'release-build.json'))
  if ($CapacityExceptionPath) {
    Copy-Item -LiteralPath $CapacityExceptionPath -Destination (Join-Path $temporary 'capacity-exception.json')
    $files += (Join-Path $temporary 'capacity-exception.json')
  }
  if ($ReleaseMode -eq 'NO_DATABASE_MIGRATION') {
    $files += (Join-Path $root 'scripts/release-no-database-migration.cjs')
  }
  $archiveArg = '-'; $checksumArg = '-'
  if ($ImageSource -eq 'Offline') {
    $checksum = Join-Path $temporary 'image.tar.sha256'
    [System.IO.File]::WriteAllText($checksum, "$($identity.offlineArchiveSHA256)  image.tar" + [char]10)
    $archiveArg = "$remote/image.tar"; $checksumArg = "$remote/image.tar.sha256"
  }
  Run ssh ($sshOptions + @($ServerTarget,"umask 077; test ! -e '$remote' && mkdir '$remote'"))
  Assert-ServerCapacity
  foreach ($file in $files + @((Join-Path $root 'deployment/shared-host/scripts/release-formal-slot.sh'),(Join-Path $root 'deployment/shared-host/scripts/common.sh'),(Join-Path $root 'scripts/prepare-release-model.cjs'),(Join-Path $root 'scripts/release-production-smoke.cjs'),(Join-Path $root 'scripts/release-capacity-exception.cjs'))) {
    Run scp ($scpOptions + @($file,($ServerTarget + ":$remote/")))
  }
  if ($ImageSource -eq 'Offline') {
    Run scp ($scpOptions + @($ArchivePath,($ServerTarget + ":$archiveArg")))
    Run scp ($scpOptions + @($checksum,($ServerTarget + ":$checksumArg")))
    Run ssh ($sshOptions + @($ServerTarget,"chmod 600 -- '$archiveArg' '$checksumArg'"))
  }
  $remoteCommand = "${modePrefix}MARKETCLAW_FORMAL_RELEASE_APPROVED=RELEASE_APPROVED_MARKETCLAW_ONLY MARKETCLAW_FORMAL_SLOT_PROFILE=/opt/marketclaw/release-runner/production.env sh '$remote/release-formal-slot.sh' '$Version' '$Commit' '$remote/release-build.json' '$archiveArg' '$checksumArg' '$remote/release-production-smoke.cjs' '$ImageDigest'"
  if ($CapacityExceptionPath) {
    Run ssh ($sshOptions + @($ServerTarget,"chmod 600 '$remote/capacity-exception.json'"))
    $remoteCommand = "${modePrefix}MARKETCLAW_FORMAL_RELEASE_APPROVED=RELEASE_APPROVED_MARKETCLAW_ONLY node '$remote/release-capacity-exception.cjs' run '$remote/capacity-exception.json' '$Version' '$Commit' '$ImageDigest' '$remote/release-formal-slot.sh' '$remote/release-build.json' '$archiveArg' '$checksumArg' '$remote/release-production-smoke.cjs'"
  }
  Run ssh ($sshOptions + @($ServerTarget,$remoteCommand))
} finally {
  # Only the directory created by this invocation; no caller asset is moved or removed.
  $resolved = [System.IO.Path]::GetFullPath($temporary)
  $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\','/') + [System.IO.Path]::DirectorySeparatorChar
  if (-not $resolved.StartsWith($tempRoot,[System.StringComparison]::OrdinalIgnoreCase) -or
      (Split-Path $resolved -Leaf) -notmatch '^marketclaw-release-[0-9a-f]{32}$') { throw 'unsafe temporary cleanup path' }
  if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
Write-Output "DEPLOY_STATUS=TECHNICAL_CHECKS_PASSED VERSION=$Version COMMIT=$Commit BUSINESS_ACCEPTANCE=PENDING RETENTION_UNCHANGED"
