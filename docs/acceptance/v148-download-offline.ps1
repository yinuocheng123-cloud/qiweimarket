$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Net.Http
$env:GIT_CONFIG_COUNT='1'
$env:GIT_CONFIG_KEY_0='safe.directory'
$env:GIT_CONFIG_VALUE_0='C:/Users/Administrator/Documents/New project 14/marketclaw-v140-candidate-freeze'
$artifactList=gh api repos/yinuocheng123-cloud/qiweimarket/actions/runs/38043970429/artifacts | ConvertFrom-Json
$artifact=$artifactList.artifacts | Where-Object name -eq 'marketclaw-v1-offline-image-v1.4.8-d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31'
if (@($artifact).Count -ne 1 -or $artifact.expired) { throw 'Exact artifact unavailable' }
$accessToken=gh auth token
if ($LASTEXITCODE -ne 0 -or -not $accessToken) { throw 'GitHub authentication unavailable' }
$handler=[System.Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect=$false
$client=[System.Net.Http.HttpClient]::new($handler)
$client.DefaultRequestHeaders.UserAgent.ParseAdd('MarketClaw-Approved-v148-Artifact')
$client.DefaultRequestHeaders.Authorization=[System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$accessToken.Trim())
$accessToken=$null
$response=$client.GetAsync('https://api.github.com/repos/yinuocheng123-cloud/qiweimarket/actions/artifacts/'+$artifact.id+'/zip').GetAwaiter().GetResult()
if ([int]$response.StatusCode -ne 302) { throw ('Artifact redirect status '+[int]$response.StatusCode) }
$downloadUrl=$response.Headers.Location.AbsoluteUri
$downloadHost=$response.Headers.Location.Host
if ($response.Headers.Location.Scheme -ne 'https' -or $downloadHost -notmatch '(^|\.)(blob\.core\.windows\.net|githubusercontent\.com|github\.com)$') { throw 'Unexpected artifact host' }
Write-Output ('Exact artifact verified; download host='+$downloadHost+'; bytes='+$artifact.size_in_bytes)
$config='url = "'+$downloadUrl+'"'+"`n"+'output = "/opt/marketclaw/release-artifacts/v148-d53fe84/offline.zip"'+"`n"+'connect-timeout = 20'+"`n"+'max-time = 600'+"`n"+'retry = 1'+"`n"
$config | ssh -T -i C:/Users/Administrator/.ssh/marketclaw_codex_v6_ed25519 -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no root@123.60.14.103 'umask 077; mkdir -p /opt/marketclaw/release-artifacts/v148-d53fe84; curl --fail --silent --show-error --config -'
if ($LASTEXITCODE -ne 0) { throw 'Artifact transfer failed' }
$config=$null; $downloadUrl=$null; $client.Dispose(); $handler.Dispose()
Write-Output 'OFFICIAL_ARTIFACT_TRANSFER=PASS'
