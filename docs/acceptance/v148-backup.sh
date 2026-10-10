set -eu
umask 077
backup=/opt/marketclaw/backups/v148-wecom-repair-d53fe84
test ! -e "$backup"
test "$(docker inspect marketclaw-v145-7dd942a-app-1 --format '{{.Image}}')" = sha256:54f7397cc87f55f8db6c9ec9c4a8a3dd168e3424380fccec20acd7e69665ea0e
mkdir -p "$backup"
docker exec marketclaw-shared-host-internal-pilot-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup/database.dump"
test -s "$backup/database.dump"
docker exec -i marketclaw-shared-host-internal-pilot-postgres-1 pg_restore --list < "$backup/database.dump" > "$backup/database.toc"
tar -czf "$backup/storage.tar.gz" -C /var/lib/docker/volumes/marketclaw-rc9-shared-host_marketclaw-storage/_data .
tar -czf "$backup/deployment.tar.gz" -C /opt/marketclaw/release-artifacts v145-7dd942a/deployment v146-58db28a/deployment
sha256sum "$backup/database.dump" "$backup/storage.tar.gz" "$backup/deployment.tar.gz"
docker ps --format '{{.Names}}|{{.ID}}|{{.Image}}|{{.Status}}' > "$backup/containers-before.txt"
docker image inspect sha256:54f7397cc87f55f8db6c9ec9c4a8a3dd168e3424380fccec20acd7e69665ea0e --format '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}'
docker run -d --name marketclaw-v148-restore-check --network none --cpus .50 --memory 512m --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=restore_check postgres:16.10-alpine3.22 >/dev/null
trap 'docker rm -f marketclaw-v148-restore-check >/dev/null' EXIT
for i in $(seq 1 30); do docker exec marketclaw-v148-restore-check pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec -i marketclaw-v148-restore-check pg_restore -U postgres -d restore_check --no-owner --no-privileges --exit-on-error < "$backup/database.dump"
docker exec marketclaw-v148-restore-check psql -U postgres -d restore_check -Atc 'SELECT count(*) FROM "KnowledgeSource" WHERE "enterpriseId"='"'cmuhz51bl0000ox0rj6jluaqv'"';' | tee "$backup/restore-knowledge-count.txt"
test "$(cat "$backup/restore-knowledge-count.txt")" = 29
printf 'FULL_BACKUP_AND_ISOLATED_RESTORE=PASS\n'
