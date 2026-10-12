# WECOM_DATAZONE_APPLICATION_ADAPTATION_V1

## Status

`UPLOAD_ARTIFACT_READY_PENDING_PROVIDER_CONSOLE`

## Objective and boundary

- Single objective: complete the minimum Enterprise WeChat Data & Intelligence Zone program and application adaptation needed before enterprise authorization.
- Allowed: an isolated Zone program, upload artifact, provider-console configuration contract, and static/unit/smoke verification.
- Excluded: enterprise authorization, purchase, real conversation access, automatic sending, archives, quality inspection, batch scans, database changes, v1.3.2 runtime changes, and production traffic changes.
- Stop condition: the provider can upload/bind/review this artifact and then enter the enterprise-authorization step.

## Official contract checked

- A third-party application using Zone data must upload a Zone program; an owned model is optional.
- The program listens on `0.0.0.0:8080`, uses the official SDK for encrypted requests/responses, and is uploaded as a `docker export` rootfs tar.
- `conversation_new_message` supplies a short-lived token; `sync_msg` is called only inside the Zone. The implementation makes one bounded call and does not page or scan.
- The Enterprise WeChat general model is used inside the Zone; MarketClaw receives only reviewed structured analysis fields.

## CHANGE_SCOPE

- `integrations/wecom-datazone/src/core.py`: pure validation, exact single-conversation filtering, bounded model request, and strict output allowlist.
- `integrations/wecom-datazone/src/program.py`: official SDK HTTP adapter, 10-minute event-token storage, three explicit application actions, and redacted operational logging.
- `integrations/wecom-datazone/Dockerfile`, `start.sh`, `build-artifact.ps1`: Python 3.12/SDK 1.2.3 rootfs artifact build and absolute startup command.
- `integrations/wecom-datazone/config/*`: provider program/model ability contract.
- `integrations/wecom-datazone/vendor/*`: unmodified official SDK binary plus provenance and hashes.
- `integrations/wecom-datazone/tests/test_core.py`: scope, limit, output, and event-contract tests.
- `integrations/wecom-datazone/README.md`: upload/binding/manual-operation instructions and next-version application-side boundary.
- Impact: isolated pre-authorization adapter only. No application runtime, API, permission model, tenant data, production config, or user flow changed.
- Incidental refactoring/unrelated changes: none.

## DATABASE_CHANGE

`NONE` — no schema, migration, query, or production data change.

## Verification

- Linux/amd64 container build: PASS.
- Official SDK dynamic import and program import: PASS.
- Pure contract tests: 4/4 PASS.
- Container startup and `GET /health` on port 8080: PASS.
- Artifact type: rootfs tar from `docker export`, not `docker save`.
- Artifact: `integrations/wecom-datazone/artifacts/marketclaw-datazone-program-v1.tar`.
- Artifact SHA-256: `9d1d3601c3dc2b4543050487c46b684c033924c9cd101fa7960c55180356d220`.
- Secrets/config: no access token, debug token, RSA key, `.env`, database URL, server credential, or enterprise authorization data included.

## Manual boundary and blocker

The remaining blocker is external provider-console work: upload the tar, configure `/usr/local/marketclaw-datazone/start.sh`, register/bind the three abilities and Enterprise WeChat general-model ability, enable the application Data & Intelligence Zone conversation-content permission, and pass program/model review. Stop after the application is ready for enterprise authorization; do not authorize or purchase in this task.

## Related Versions

- `UNIFIED_ACCOUNT_V132`: frozen production baseline; this adaptation is isolated and must not modify it.
- `SMART_REPLY_V131`: source of the explicit automatic-chat-read downgrade and `DATAZONE_CHATDATA_48002` blocker that this prerequisite addresses without re-debugging 48002.
- `WECOM_SALES_P0`: historical third-party application, tenant, and customer-contact boundaries reused for the adaptation design.
