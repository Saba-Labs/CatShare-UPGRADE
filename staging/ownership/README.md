# Store ownership rehearsal

Only Vercel preview builds include /ownership.html and the practice panel in Settings → Account. Both use fictional identities and in-memory state. The frontend cannot call the database adapter. No live migration or identity change is included.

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
