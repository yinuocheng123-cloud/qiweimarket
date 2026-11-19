param(
    [Parameter(Mandatory)][ValidateSet('Start', 'Restart', 'Stop', 'Status')][string]$Action,
    [Parameter(Mandatory)][string]$RuntimeDirectory,
    [ValidateSet('.next-owner-acceptance', '.next-visual-champion')][string]$BuildDirectory = '.next-owner-acceptance'
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$runtime = (Resolve-Path -LiteralPath $RuntimeDirectory).ProviderPath
$dbDirectory = Join-Path $runtime 'postgres'
$urlFile = Join-Path $runtime 'database-url.txt'
$privateFile = Join-Path $runtime 'preview-private.json'
$pidFile = Join-Path $runtime 'next.pid'
$pgPort = 55684
$nextPort = 34136
$dbName = 'mc_champion_visual_20261118'
$dbRole = 'mc_champion_e2e'

if ((Split-Path -Leaf $runtime) -ne '.mc-champion-visual-72c914' -or
    (Get-Item -LiteralPath $runtime).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
    (Get-Item -LiteralPath $dbDirectory).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'This launcher is scoped to the dedicated MarketClaw acceptance directory.'
}
$configured = (Get-Content -Raw -LiteralPath $urlFile).Trim()
$url = [uri]$configured
if ($url.Scheme -ne 'postgresql' -or $url.Host -ne '127.0.0.1' -or $url.Port -ne $pgPort -or
    $url.AbsolutePath -ne "/$dbName" -or ($url.UserInfo -split ':', 2)[0] -ne $dbRole) {
    throw 'The configured database target does not match the dedicated acceptance database.'
}

function Get-ListenerOwner([int]$Port) {
    $rows = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
    if ($rows.Count -eq 0) { return }
    if ($rows.Count -ne 1 -or $rows[0].LocalAddress -ne '127.0.0.1') {
        throw "Unexpected listener scope or number on port $Port."
    }
    return [int]$rows[0].OwningProcess
}

function Find-PreviewProcess {
    if (-not (Test-Path -LiteralPath $pidFile)) { return }
    $previewPid = [int](Get-Content -LiteralPath $pidFile)
    $entry = Get-CimInstance Win32_Process -Filter "ProcessId=$previewPid"
    if ($entry -and ($entry.Name -ne 'node.exe' -or
        $entry.CommandLine -notmatch 'next[/\\]dist[/\\]bin[/\\]next.*\bstart\b.*--hostname 127\.0\.0\.1.*--port 34136(?:\s|$)')) {
        if (Get-ListenerOwner $nextPort) { throw 'Refusing to manage an unrecognized process.' }
        return
    }
    return $entry
}

function Stop-PreviewApp {
    $entry = Find-PreviewProcess
    $owner = Get-ListenerOwner $nextPort
    if ($owner -and (!$entry -or $entry.ProcessId -ne $owner)) {
        throw 'The application port belongs to a different process.'
    }
    if ($entry) {
        Stop-Process -Id $entry.ProcessId
        Wait-Process -Id $entry.ProcessId -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile }
}

function Assert-DatabaseTarget {
    $pgListener = Get-ListenerOwner $pgPort
    if (-not $pgListener) { throw 'The dedicated database is not listening.' }
    $expectedPid = [int](Get-Content -LiteralPath (Join-Path $dbDirectory 'postmaster.pid') -TotalCount 1)
    if ($pgListener -ne $expectedPid) { throw 'The database port belongs to another process.' }
    $oldPassword = $env:PGPASSWORD
    $oldTimeout = $env:PGCONNECT_TIMEOUT
    try {
        $env:PGPASSWORD = [uri]::UnescapeDataString(($url.UserInfo -split ':', 2)[1])
        $env:PGCONNECT_TIMEOUT = '5'
        $fingerprint = psql -X -h 127.0.0.1 -p $pgPort -U $dbRole -d $dbName -v ON_ERROR_STOP=1 -Atc "SELECT current_database() || '|' || current_setting('data_directory')"
        $dbIdentity = $fingerprint -split '\|', 2
        if ($dbIdentity[0] -ne $dbName -or [IO.Path]::GetFullPath($dbIdentity[1]) -ne $dbDirectory) {
            throw 'Refusing to use PostgreSQL outside the verified acceptance directory.'
        }
    } finally {
        $env:PGPASSWORD = $oldPassword
        $env:PGCONNECT_TIMEOUT = $oldTimeout
    }
}

function Invoke-PgControl([string]$Operation) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $common = @('-D', ('"' + $dbDirectory + '"'), '-w')
    $arguments = if ($Operation -eq 'start') {
        $common + @('-l', ('"' + (Join-Path $runtime 'postgres.log') + '"'), '-o', ('"-h 127.0.0.1 -p ' + $pgPort + '"'), 'start')
    } else { $common + @('-m','fast','stop') }
    $process = Start-Process -WindowStyle Hidden -FilePath (Get-Command pg_ctl).Source -ArgumentList $arguments -PassThru `
        -RedirectStandardOutput (Join-Path $runtime "postgres-$Operation-$stamp.log") `
        -RedirectStandardError (Join-Path $runtime "postgres-$Operation-$stamp-error.log")
    if (-not $process.WaitForExit(30000) -or $process.ExitCode -ne 0) { throw "PostgreSQL $Operation failed; inspect the acceptance runtime log." }
}

if ($Action -eq 'Stop') {
    Stop-PreviewApp
    if (Get-ListenerOwner $pgPort) {
        Assert-DatabaseTarget
        Invoke-PgControl 'stop'
    }
    [ordered]@{ service = 'stopped'; database = 'stopped'; dataRetained = $true } | ConvertTo-Json
    return
}
if ($Action -eq 'Status') {
    $app = Find-PreviewProcess
    $http = $null
    if ($app -and (Get-ListenerOwner $nextPort) -eq $app.ProcessId) {
        try { $http = (Invoke-WebRequest 'http://127.0.0.1:34136/api/health' -TimeoutSec 3).StatusCode } catch { }
    }
    $db = Get-ListenerOwner $pgPort
    if ($db) { Assert-DatabaseTarget }
    [ordered]@{ http = $http; previewPid = $app.ProcessId; databasePid = $db; database = $dbName } | ConvertTo-Json
    return
}

if (-not (Test-Path -LiteralPath (Join-Path $repo "$BuildDirectory/BUILD_ID"))) { throw "The acceptance build is missing: $BuildDirectory." }
if ($Action -eq 'Restart') { Stop-PreviewApp }
if (-not (Get-ListenerOwner $pgPort)) { Invoke-PgControl 'start' }
Assert-DatabaseTarget

$entry = Find-PreviewProcess
$owner = Get-ListenerOwner $nextPort
if ($owner -and (!$entry -or $entry.ProcessId -ne $owner)) { throw 'The application port is already in use by a different process.' }
if (-not $entry) {
    $state = Get-Content -Raw -LiteralPath $privateFile | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace($state.sessionSecret) -or $state.sessionSecret.Length -lt 32) { throw 'The acceptance session secret is missing.' }
    $previewEnv = @{
        DATABASE_URL = $configured
        AUTH_MODE = 'required'
        NODE_ENV = 'production'
        MARKETCLAW_SESSION_SECRET = [string]$state.sessionSecret
        MARKETCLAW_NEXT_DIST_DIR = $BuildDirectory
        MARKETCLAW_KNOWLEDGE_V1_ENABLED = 'true'
        NEXT_TELEMETRY_DISABLED = '1'
    }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $previous = @{}
    try {
        foreach ($name in $previewEnv.Keys) {
            $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
            [Environment]::SetEnvironmentVariable($name, $previewEnv[$name], 'Process')
        }
        $next = Start-Process -WindowStyle Hidden -FilePath (Get-Command node).Source -WorkingDirectory $repo `
            -ArgumentList 'node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','34136' -PassThru `
            -RedirectStandardOutput (Join-Path $runtime "preview-$stamp.log") `
            -RedirectStandardError (Join-Path $runtime "preview-$stamp-error.log")
        $next.Id | Set-Content -LiteralPath $pidFile
    } finally {
        foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    }
}
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    $health = $null
    $active = Find-PreviewProcess
    if ($active -and (Get-ListenerOwner $nextPort) -eq $active.ProcessId) {
        try { $health = (Invoke-WebRequest 'http://127.0.0.1:34136/api/health' -TimeoutSec 2).StatusCode } catch { }
    }
    if ($health -eq 200) {
        [ordered]@{ http = $health; previewPid = $active.ProcessId; database = $dbName; login = 'http://127.0.0.1:34136/login' } | ConvertTo-Json
        return
    }
    Start-Sleep -Milliseconds 500
}
throw 'The acceptance app did not become healthy; inspect the runtime log.'
