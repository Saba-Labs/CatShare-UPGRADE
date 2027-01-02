## Phase 3 isolated handoff

From the repository root with both sets of dependencies installed, run `node --test --test-name-pattern='Phase 3' staging/ownership/bridge.test.mjs`. This creates two synthetic logins and exercises the five compatibility migrations before loading the staging SQL. It restores a PGlite data directory, compares all populated inventory tables, checks a sample ZIP, rejects stale approvals, rolls back a confirmed handoff, then repeats it through commit. The recipient must see two separate catalogues even when product IDs collide. The sender must see an empty workspace and lose access to the old media namespace.

The fixture supplies clearance flags, synthetic sessions, a local image and provider metadata. It cannot authorize production. Before any live move, verify a separate hosted restore, real device sync and old-client rejection, the full R2 inventory and saved media, provider sandbox authorization and webhook routing. Require fresh approval from both accounts against the final snapshot. Do not install the staging SQL in the shared project.

## Production compatibility

The three Phase 2 migrations in supabase/migrations are separate from the isolated transfer SQL. Apply them in timestamp order after the Phase 1 registry and account guard. The bridge validates the 13 existing keys and reuses the registry namespace. Removing a login alone leaves the business intact. Explicit self-deletion remains limited to a verified first-generation owner of their original namespace. The access migration adds restrictive seller policies without granting any new direct access. Public storefront reads and customer order intake retain their existing rules. The checkout lookup requires the service role. Historical unassigned keys are reserved against accidental reuse without granting access.

Rollback the application independently if necessary. The previous client can still use its original UID and image folders. Never restore login cascades after a login has been retired. Keep reassignment locked until the isolated test covers old clients, device sync, backups, checkout, webhooks and provider authorization. A compatibility deployment does not authorize a transfer.

## Phase 2 rehearsal

Start with a disposable restore containing the Phase 1 registry and guarded legacy account deletion. The cutover revokes legacy deletion and keeps login-bound notification tokens separate from the 13 business foreign keys. Run business.sql, workspace.sql, the generated seller SQL and transfer.sql in that order. The rehearsal upgrades the original registry in place and retires the single-login lookup. An unmatched account or record stops the transaction. Roll back and reconcile the original ownership before retrying. Never assign an unknown row to the currently signed-in user.

For known unassigned records only, isolation.sql creates an empty, private review list before business.sql. An administrator may record the approved area, exact record ID and sha256(convert_to(to_jsonb(t)::text,'UTF8')) from the original row in the same restore. Never populate the list automatically. All records must match exactly or the upgrade rolls back. Approved records stay in the same tables with no business and cannot be changed or deleted by the app. Reconciliation requires independent ownership evidence. Leave this list absent for strict rejection of every unmatched row.

In the isolated seller environment each upload grant renews the same hold as device access. Issuing a new upload during review is blocked and existing short-lived upload URLs time out before approval. Permanent deletion stays disabled in this environment.

The fixtures exercise all 24 business tables. The seller API reads paid plan details under the ownership lock and excludes purchase tokens. Push tokens stay with the login. These scripts are excluded from shared migrations. Passing local tests does not certify a production cutover.

> **Phase 1** uses supabase/migrations/20270102125745_business_identity.sql with the later account deletion guard. The private cs_identity registry assigns a permanent business ID and keeps the login UUID as its storage namespace. A new auth user gets a mapping in the signup transaction. The 24 private views resolve existing rows, including later writes from older clients. Unmatched rows remain visible to administrators with a null business_id. Existing tables, row policies, foreign keys and storage paths are unchanged. Anonymous callers cannot read the resolver. The ordinary client keeps the legacy offline namespace even when disconnected.
>
> The owner is locked during coexistence. Before future cutover, reuse these IDs, validate unassigned rows and replace all login-bound access checks, old app versions, deletion cascades and background jobs. Do not install the disposable scripts below in production.

# Store ownership rehearsal

The separate /ownership.html page is practice only. The normal preview pauses the ZIP workflow and shows Business UID in Settings → Account. The sample outcome never authorizes a live move.

Run node review.mjs to emit the independent review migration. Only a database administrator can enroll the verified pair. The review captures same-database snapshots and excludes push tokens, integration metadata, provider account IDs and purchase tokens. It does not copy media files. Each participant sees their own counts, the other email and shared review status for seven days. Expiry closes access. Administrators must remove expired checkpoints, copies and pilot rows after the recovery window. No review action alters business records or authorizes a handover.

All business cutover files below remain disposable-only. In the isolated transfer RPC an administrator can bind clearance.approved_services to the exact business_private.services result after separately verifying provider authorization, routing, subscription eligibility, restore and theme access. Recipient services block the operation. The paid plan and provider rows retain their original storage keys. Access follows the selected business and generation. Trials follow the login. It cannot change external merchant ownership or Google Play billing. Legacy clients must stay excluded until those paths use business-aware authorization.

Run npm install and npm test in this directory. PGlite runs a new in-memory database. The reference adapter only models one pair and a stable business ID. Duplicate calls are serialized in this test environment. Exercise real concurrent PostgreSQL sessions separately before release.

## Release blockers

- Introduce a stable business ID across seller tables, storage keys, cleanup jobs, storefront, custom domains and theme entitlements. Reconcile counts, file access and order links against a restored backup. Preserve login IDs and private credentials.
- Require server-verified identities, fresh sign-in proofs after each approval, single-use invitations and recipient matching. Restrict event reads to participants. Rate limit invitations and notify both parties.
- Recheck all recipient data, billing and integrations inside a locked transaction. Keep payment secrets and subscriptions separate until independently cleared. Prevent competing invitations across stores.
- Fence writes by ownership version in every API, database policy and sync worker. Drain pending changes and test offline queues, device cache separation and former owner denial including R2 access.
- Test rollback, restore and concurrent requests in isolated staging before a separate release decision.

## Preservation checks

inventory.mjs builds a SELECT-only inventory for two verified IDs in a trusted administrative session. It counts rows in reviewed areas without returning payloads. A recipient configuration counts as data. Every result blocks live transfers. Review schema drift separately before expanding coverage. A primary URL is only a reference. It does not establish object existence, correct permissions or backup integrity.

protect.mjs compares the invitation snapshot with the locked rehearsal immediately before transfer and again after writes. Changed records require a new review. A post-write mismatch throws inside the database transaction. Synthetic byte fixtures and sample records exercise failure handling. They cannot prove actual R2 coverage or recover missing images. No live records, secrets, device data or account identifiers belong in the test fixtures.

## Offline handover and recovery

handover.test.mjs creates disposable accounts with selected CatShare column types from sample.sql. It exercises owner reassignment in embedded PostgreSQL, including indirect store references, two approval roles, a restored database dump, simulated object permissions, client version checks and rollback after a trigger corrupts stock. No hosted credentials are used. This additional test does not reproduce production triggers, policies, constraints, authentication, queues or external side effects. The table locks and whole-table comparisons are for a tiny isolated database only.

media.mjs provides a read-only AWS SDK adapter (dependency in the root application) for comparing a seller prefix against a separate backup bucket. It checks the supplied keys and every listed file under that prefix. Other asset prefixes, local-only edits and external links need separate inventories. Tests use memory readers. A successful comparison alone cannot authorize a transfer.

## Business ID cutover prototype (preferred design)

business.sql, business.mjs and business.test.mjs supersede the per-row reassignment approach for future development. Only run npm test here. The migration is intentionally outside the automatic migrations path and requires a disposable sandbox. It **blocks direct legacy access**, including ordinary storefront queries. Do not install it on a shared project.

- Authentication identifies a person. Each business has its own UUID, current owner and generation. Legacy UID columns are preserved as stable storage namespaces. The migration replaces cascading auth references for business data. New namespaces are random.
- A verified recipient can keep their own separate businesses. The old empty-account rule belongs to the earlier reassignment prototype. No businesses merge. A sender with no remaining business gets a new empty one.
- Use the trusted adapter inside a database transaction. Require authenticated server identity and fresh login proof. Use business ID and generation in every device queue, cache and authorization check. Existing URLs retain their original path. Authorize file operations through the current business owner.
- Hosted release still requires replacing legacy direct queries, privileged RPCs, storefront paths, deletion handlers, subscription checks, integrations and R2 cleanup. Implement a trusted clearance issuer using actual restore, sync and media evidence. Never accept clearance flags from clients. No issuer or live transfer route is shipped.
- The tests use reduced tables, synthetic identities and one embedded PostgreSQL process. Test hosted roles, actual triggers, concurrent sessions, storage permissions and restore before rollout. Measure backfill locks and disk use on a restored copy before planning a batched migration.

## App integration on isolated preview infrastructure

The account panel requires a Vercel preview build with VITE_CS_BUSINESS_STAGE=1. It only queries on opening. Use the same disposable Supabase project on the server and browser. The test harness installs workspace.sql after business.sql. Only a trusted administrator may configure the single staging HTTPS origin in business_private.media_origin. The API requires CS_BUSINESS_STAGE=1 plus CS_STAGE_BUCKET equal to the isolated R2_BUCKET_NAME. Use separate staging credentials and an empty test bucket. Do not point a preview at production services.

The panel pages through products, Shelf, categories, catalogue definitions, orders, storefronts, page presence and stock. Scoped subtitle and gallery edits require an IndexedDB recovery write, server revision and matching business generation. Reopen or refresh to read remote edits. Browser tabs also invalidate one another. Conflicts keep the local draft for comparison without replay. A presigned PUT can remain valid for 30 seconds. It targets a fresh key and attaching it to a product requires a separate ownership check. A failed attachment can leave an unreferenced test object.

In the original workspace-only test, subscriptions and providers are blocked by default. Both parties are checked at invitation and confirmation, including changes made after acceptance. The checks block transfers and never return credentials. They do not migrate paid plans or reconnect providers. Existing seller screens, automatic offline queues, live payments, public checkout and cleanup workers remain on legacy paths. The migration still blocks legacy table access. Do not deploy it to a live project.

## Regular seller screens in isolated builds

The preview-only seller entry is selected by Vite when both preview settings above are enabled. Keep the browser, API and R2 settings aligned. In the same disposable test session, after workspace.sql, install the SQL generated by node build-seller.mjs. The generated catalogue RPCs use the checked-in revision-aware catalogue migration. Stock operations require the existing CatShare inventory functions. The tests use a stand-in for the final inventory routine to check the access boundary.

Sign in and choose Open seller workspace. The application validates the session before loading the seller screens. Switching reloads the app, keeping caches and unfinished edits separate by actor, business and generation. Seller REST requests carry the business and generation. The database enforces these values against auth.uid(). Trials stay with the login. Paid plans follow the selected business. The inventory adapter authorizes inventory and order IDs before invoking the legacy stock functions. Permanent deletion, live payment processing, provider changes and unlisted RPCs are disabled.

Only test with disposable data. Existing legacy functions, storage listeners, native caches, public storefronts, background tasks, real payment flows and external clients require a separate rollout review. This setup does not enable live transfers or prove complete hosted isolation. Confirm the restored schema and test all hosted permissions, triggers, offline queues and storage operations before any production change.

## Test transfers with verified sessions

On a disposable database only, install transfer.sql after workspace.sql and the generated seller SQL. The account panel in the isolated build uses Check transfers. Ordinary previews use the separate read-only readiness checks. No production migration or browser-issued clearance is supplied.

1. Use separate verified test logins and an isolated backup. Before review, close the seller workspace on every device and reconcile unconfirmed drafts, including local-only images. Stop all writers and verify restoration and object coverage. Leaving a browser open can renew its permit. A timeout alone does not prove that edits have synced.
2. Only the trusted test administrator may record clearance for the exact business, generation and intended recipient after the independent checks. The database blocks review during an active device permit and blocks new permits during review. Wait up to six minutes after the last device check. New data changes invalidate clearance. Never force approval or edit owner IDs directly.
3. Sign in as the sender, check transfers and invite the pre-approved recipient. Sign in afresh as recipient after invitation, check both IDs and accept. Sign in afresh as sender after acceptance and confirm. Each approval requires a valid session created in the last five minutes. A request lasts up to 24 hours and may need earlier review renewal. Cancel or decline an expired request before restarting. Reload status before retrying an ambiguous response.
4. Verify both accounts, the original store link, orders, inventory, Shelf, catalogue images and edit conflicts. The old login keeps its other businesses or receives a new empty one. A recipient's existing business remains separate. Sign in online and rebuild the transferred catalogue on the receiving device before trying offline sharing.

### Device scope

The isolated seller build wraps Capacitor filesystem operations in a business, generation and actor directory. Startup requires a server check. Sharing from an already open session works offline for up to five minutes since the last successful permit request. Reconnect, focus, page restoration and same-origin transfer notifications recheck access. Scope checks protect app operations and cannot recall previously exported files.

For a native test upgrade, a trusted administrator can populate business_private.originals with the business ID, product ID, current product xmin revision and lowercase SHA-256 of an independently verified source file. Only a first-generation original owner may copy matching canonical Products photos. Existing files are preserved. Unverified or noncanonical originals, Shelf and variants require separate reconciliation. Price renders are rebuilt from current data. No manifest is inferred from the old folder alone. Native bridge and share-sheet tests on physical devices, full hosted integration, older clients, public and background workers, rate limiting and production migration remain release gates.


## Reviewed pair media export

Apply readiness.sql then checkpoint.sql after the separate review migration. A trusted administrator can call cs_review_private.checkpoint for an already reviewed pair to capture later edits without replacing the original. No checkpoint authorizes a transfer. Account checks compare against the latest saved copy. A browser recovery count covers that browser and origin only.

The paused review component previously let the sender download a media ZIP and verify the saved copy against a fresh R2 listing and byte comparison. Both products/UID/ and UID/ are required inventory scopes. Account changes, incomplete pages, unsupported objects, files over 32 MiB and inventories over 180 MiB or 1500 files block the export. These checks are specific to the enrolled R2 public origin. The browser result is informational and never creates server clearance.

The disposable seller RPC keeps provider references at the stable order namespace. Production service handlers still require business-aware authorization and live provider validation. Never enable the isolated SQL bundle on the shared database.
