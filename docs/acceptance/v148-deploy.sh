set -eu
umask 077
release=/opt/marketclaw/release-artifacts/v148-d53fe84
old=/opt/marketclaw/release-artifacts/v146-58db28a/deployment
active=/opt/marketclaw/release-artifacts/v145-7dd942a/deployment
archive=marketclaw-v1.4.8-d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31.tar
test "$(docker inspect marketclaw-v145-7dd942a-app-1 --format '{{.Image}}')" = sha256:54f7397cc87f55f8db6c9ec9c4a8a3dd168e3424380fccec20acd7e69665ea0e
test ! -e "$release/deployment"
mkdir -p "$release/artifact" "$release/deployment"
gzip -dc "$release/$archive.gz" > "$release/artifact/$archive"
cd "$release/artifact"
printf 'c020e9e16cfdc3c2bc7bc44d025e49dad8c7a5c6b33b3b8d0a55a715d90acb34  %s\n' "$archive" | sha256sum -c -
docker load -i "$archive"
image=$(docker image inspect ghcr.io/yinuocheng123-cloud/marketclaw:v1.4.8 --format '{{.Id}}')
test "$(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" = d53fe841d88c4ebb44a4ac1ddeb8e8c2f8728d31
test "$(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.version"}}')" = v1.4.8
cp /opt/marketclaw/backups/v148-wecom-repair-d53fe84/release-build.json "$release/release-build.json"
for kind in candidate active; do
  sed -e "s|^MARKETCLAW_IMAGE=.*|MARKETCLAW_IMAGE=$image|" -e 's|^MARKETCLAW_RELEASE_ID=.*|MARKETCLAW_RELEASE_ID=v1.4.8|' "$old/.$kind.env" > "$release/deployment/.$kind.env"
done
sha256sum "$active/compose.yml" "$active/compose.network.yml" "$active/Caddyfile" "$old/.runtime.env" > "$release/deployment/unchanged.sha256"
docker compose --env-file "$release/deployment/.candidate.env" -f "$old/compose.yml" -f "$old/compose.network.yml" up -d --no-build --pull never --wait --wait-timeout 90 app caddy
test "$(curl -fsS -H 'Host: market.zhengmu.cn' http://127.0.0.1:3255/api/health)" = '{"status":"ok"}'
test "$(docker inspect marketclaw-v146-58db28a-app-1 --format '{{.Image}}')" = "$image"
docker exec marketclaw-v146-58db28a-app-1 node -e 'const fs=require("fs");const id=fs.readFileSync(".next/BUILD_ID","utf8").trim();if(!id.includes("d53fe841d88c"))process.exit(1);console.log("CANDIDATE_BUILD_ID="+id);'
printf 'CANDIDATE_READY image=%s\n' "$image"
