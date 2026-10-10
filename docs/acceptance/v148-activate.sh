set -eu
umask 077
release=/opt/marketclaw/release-artifacts/v148-d53fe84
old=/opt/marketclaw/release-artifacts/v146-58db28a/deployment
active=/opt/marketclaw/release-artifacts/v145-7dd942a/deployment
cd "$release/deployment"
sha256sum -c unchanged.sha256
image=$(docker image inspect ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.8 --format '{{.Id}}')
test "$(docker inspect marketclaw-v146-58db28a-app-1 --format '{{.Image}}')" = "$image"
test "$(docker inspect marketclaw-v146-58db28a-app-1 --format '{{.State.Health.Status}}')" = healthy
rollback(){
  docker compose --env-file "$old/.active.env" -f "$active/compose.yml" -f "$active/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
  printf 'APPLICATION_ROLLBACK=V146\n'
}
if ! docker compose --env-file "$release/deployment/.active.env" -f "$active/compose.yml" -f "$active/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy; then rollback; exit 1; fi
healthy=false
for i in $(seq 1 15); do
  if curl -fsS -D "$release/deployment/public-health.headers" https://market.zhengmu.cn/api/health -o "$release/deployment/public-health.json" && grep -qi 'x-marketclaw-release: v1.4.8' "$release/deployment/public-health.headers" && grep -q '"status":"ok"' "$release/deployment/public-health.json"; then healthy=true; break; fi
  sleep 2
done
if test "$healthy" != true; then rollback; exit 1; fi
test "$(docker inspect marketclaw-v145-7dd942a-app-1 --format '{{.Image}}')" = "$image"
sha256sum -c unchanged.sha256
docker compose --env-file "$release/deployment/.candidate.env" -f "$old/compose.yml" -f "$old/compose.network.yml" stop app caddy
printf 'DEPLOY_STATUS=DEPLOYED VERSION=v1.4.8 COMMIT=d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31 HEALTH_STATUS=PASS ROLLBACK_READY=V146\n'
