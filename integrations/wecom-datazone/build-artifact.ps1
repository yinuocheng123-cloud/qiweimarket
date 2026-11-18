param(
  [string]$OutputPath = "artifacts/marketclaw-datazone-program-pr111-panel-sample-local-20261118.tar"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$output = Join-Path $root $OutputPath
$manifestPath = "$output.manifest.json"

if ((Test-Path -LiteralPath $output) -or (Test-Path -LiteralPath $manifestPath)) {
  throw "Refusing to overwrite existing artifact: $output"
}

$version = 'pr111-panel-sample-local-20261118'
$sources = @('Dockerfile', 'requirements.lock', 'start.sh', 'src/core.py', 'src/program.py', 'src/knowledge_copy.py', 'config/program-config.json', 'config/model-prompt.md', 'vendor/wwspecapisdk.py312.so', 'tests/test_core.py', 'tests/test_knowledge_copy.py', 'tests/test_contract_version.py', 'tests/test_event_retention.py', 'build-artifact.ps1')
$hashes = [ordered]@{}
foreach ($source in $sources) { $hashes[$source] = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $root $source)).Hash.ToLowerInvariant() }
$sha256 = [System.Security.Cryptography.SHA256]::Create()
try {
  $identity = $sha256.ComputeHash([System.Text.Encoding]::UTF8.GetBytes(($hashes | ConvertTo-Json -Compress)))
} finally {
  $sha256.Dispose()
}
$sourceDigest = ([System.BitConverter]::ToString($identity) -replace '-', '').ToLowerInvariant()
$image = "marketclaw-datazone-program:review-$($sourceDigest.Substring(0,12))"
$repository = (Resolve-Path (Join-Path $root '../..')).Path.Replace('\', '/')
$revision = git -c "safe.directory=$repository" -C $root rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve source baseline' }
$dirtySources = git -c "safe.directory=$repository" -C $root diff --name-only HEAD -- $sources
if ($LASTEXITCODE -ne 0 -or $dirtySources) { throw "Artifact sources must exactly match committed baseline: $dirtySources" }

# No automatic base refresh or overwrite of the historical uploaded artifact.
docker build --platform linux/amd64 --build-arg "SOURCE_REVISION=$revision" --build-arg "REVIEW_VERSION=$version" --label "org.marketclaw.source-digest=$sourceDigest" --label "org.opencontainers.image.revision=$revision" --label "org.opencontainers.image.version=$version" --tag $image $root
if ($LASTEXITCODE -ne 0) { throw 'DataZone build/tests failed; no upload artifact created' }
$containerId = docker create $image
if ($LASTEXITCODE -ne 0) { throw 'Cannot create export container' }
try {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $output) | Out-Null
  docker export --output $output $containerId
  if ($LASTEXITCODE -ne 0) { throw 'Rootfs export failed' }
} finally {
  docker rm $containerId | Out-Null
}

$artifactHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $output).Hash.ToLowerInvariant()
$imageId = docker image inspect --format '{{.Id}}' $image
if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve built image identity' }
$dependencyLock = docker run --rm --network none $image python3 -m pip freeze --all
if ($LASTEXITCODE -ne 0) { throw 'Cannot verify installed dependency lock' }
[ordered]@{
  version = $version; status = 'LOCAL_REVIEW_ONLY_NOT_UPLOADED'; baselineCommit = $revision
  sourceDigest = $sourceDigest; sourceFiles = $hashes; image = $image; imageId = $imageId
  artifact = (Split-Path -Leaf $output); artifactSha256 = $artifactHash
  dependencies = $dependencyLock; sdkVersion = '1.2.3'
  officialContracts = @('99843:program_notify', '99849:spec_notify_app', '101365:sync_msg', '100289:general_model')
  format = 'docker-export-rootfs'; restoreMethod = 'docker import'; realWecomAcceptance = 'EXTERNAL_PENDING'
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifestPath -Encoding utf8
Write-Output "Review artifact: $output"
Write-Output "SHA256: $artifactHash"
