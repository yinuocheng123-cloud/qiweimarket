set -eu
umask 077
release=/opt/marketclaw/release-artifacts/v149-e4c576f
rollback_env=/opt/marketclaw/release-artifacts/v148-d53fe84/deployment
candidate=/opt/marketclaw/release-artifacts/v146-58db28a/deployment
active=/opt/marketclaw/release-artifacts/v145-7dd942a/deployment
backup=/opt/marketclaw/backups/v149-entry-recovery-e4c576f
archive=marketclaw-v1.4.9-e4c576ff2441af3ec661ef214d2cb3c7d88eaeca.tar
rollback_image=sha256:854df49650453c88273e4cd40ee9816ec9cf8b84599796d13a6cb09d78fb4d06
test "$(docker inspect marketclaw-v145-7dd942a-app-1 --format '{{.Image}}')" = "$rollback_image"
test "$(docker inspect marketclaw-v146-58db28a-app-1 --format '{{.State.Status}}')" = exited
sha256sum -c "$backup/unchanged.sha256"
sha256sum -c "$backup/backup.sha256"
test ! -e "$release/deployment"
mkdir -p "$release/artifact" "$release/deployment"
gzip -dc "$release/$archive.gz" > "$release/artifact/$archive"
cd "$release/artifact"
printf 'd065436749b24a6ac12ae409d5eb859e5cf467f1aff97d637afa3e82e4cd0d0f  %s\n' "$archive" | sha256sum -c -
docker load -i "$archive"
image=$(docker image inspect ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.9 --format '{{.Id}}')
test "$(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" = e4c576ff2441af3ec661ef214d2cb3c7d88eaeca
test "$(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.version"}}')" = v1.4.9
for kind in candidate active; do
  sed -e "s|^MARKETCLAW_IMAGE=.*|MARKETCLAW_IMAGE=$image|" -e 's|^MARKETCLAW_RELEASE_ID=.*|MARKETCLAW_RELEASE_ID=v1.4.9|' "$rollback_env/.$kind.env" > "$release/deployment/.$kind.env"
done
stop_candidate() {
  docker compose --env-file "$release/deployment/.candidate.env" -f "$candidate/compose.yml" -f "$candidate/compose.network.yml" stop app caddy
}
trap stop_candidate EXIT
docker compose --env-file "$release/deployment/.candidate.env" -f "$candidate/compose.yml" -f "$candidate/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
test "$(docker inspect marketclaw-v146-58db28a-app-1 --format '{{.Image}}')" = "$image"
docker exec marketclaw-v146-58db28a-app-1 node -e 'if(require("fs").readFileSync(".next/BUILD_ID","utf8").trim()!=="e4c576ff2441")process.exit(1)'
node "$release/v149-entry-smoke.cjs" http://127.0.0.1:3255 > "$release/deployment/candidate-probes.log"
cat "$release/deployment/candidate-probes.log"
sha256sum -c "$backup/unchanged.sha256"
rollback() {
  docker compose --env-file "$rollback_env/.active.env" -f "$active/compose.yml" -f "$active/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
  test "$(docker inspect marketclaw-v145-7dd942a-app-1 --format '{{.Image}}')" = "$rollback_image"
  curl -fsS -D "$release/deployment/rollback-health.headers" https://market.zhengmu.cn/api/health -o "$release/deployment/rollback-health.json"
  grep -qi 'x-marketclaw-release: v1.4.8' "$release/deployment/rollback-health.headers"
  sha256sum -c "$backup/unchanged.sha256"
  printf 'APPLICATION_ROLLBACK=V148\n'
}
if ! docker compose --env-file "$release/deployment/.active.env" -f "$active/compose.yml" -f "$active/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy; then rollback; exit 1; fi
healthy=false
for i in $(seq 1 15); do
  if curl -fsS -D "$release/deployment/public-health.headers" https://market.zhengmu.cn/api/health -o "$release/deployment/public-health.json" && grep -qi 'x-marketclaw-release: v1.4.9' "$release/deployment/public-health.headers" && grep -q '"status":"ok"' "$release/deployment/public-health.json"; then healthy=true; break; fi
  sleep 2
done
if test "$healthy" != true; then rollback; exit 1; fi
if ! node "$release/v149-entry-smoke.cjs" https://market.zhengmu.cn > "$release/deployment/production-probes.log"; then rollback; exit 1; fi
cat "$release/deployment/production-probes.log"
if ! test "$(docker inspect marketclaw-v145-7dd942a-app-1 --format '{{.Image}}')" = "$image"; then rollback; exit 1; fi
if ! docker exec marketclaw-v145-7dd942a-app-1 node -e 'if(require("fs").readFileSync(".next/BUILD_ID","utf8").trim()!=="e4c576ff2441")process.exit(1)'; then rollback; exit 1; fi
sha256sum -c "$backup/unchanged.sha256"
printf 'DEPLOY_STATUS=DEPLOYED VERSION=v1.4.9 COMMIT=e4c576ff2441af3ec661ef214d2cb3c7d88eaeca HEALTH_STATUS=PASS ROLLBACK_READY=V148 IMAGE=%s\n' "$image"
