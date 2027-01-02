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
