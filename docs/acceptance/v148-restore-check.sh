set -eu
backup=/opt/marketclaw/backups/v148-wecom-repair-d53fe84
test -s "$backup/database.dump"
docker run -d --name marketclaw-v148-restore-check --network none --cpus .50 --memory 512m --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=restore_check postgres:16.10-alpine3.22 >/dev/null
trap 'docker rm -f marketclaw-v148-restore-check >/dev/null' EXIT
ready=false
for i in $(seq 1 40); do
  if docker exec marketclaw-v148-restore-check sh -c 'test "$(head -n 1 /var/lib/postgresql/data/postmaster.pid 2>/dev/null)" = 1 && pg_isready -U postgres' >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
test "$ready" = true
docker exec -i marketclaw-v148-restore-check pg_restore -U postgres -d restore_check --no-owner --no-privileges --exit-on-error < "$backup/database.dump"
docker exec marketclaw-v148-restore-check psql -U postgres -d restore_check -Atc 'SELECT count(*) FROM "KnowledgeSource" WHERE "enterpriseId"='"'cmuhz51bl0000ox0rj6jluaqv'"';' | tee "$backup/restore-knowledge-count.txt"
test "$(cat "$backup/restore-knowledge-count.txt")" = 29
printf 'FULL_BACKUP_AND_ISOLATED_RESTORE=PASS\n'
