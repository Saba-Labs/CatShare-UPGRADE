# Optional urbanKID Blush theme

Blush uses its own page editor for text, images and homepage section order. The normal CatShare layout remains in the draft. This does not import the pages as draggable blocks.

## Local editor preview

In the verified store’s homepage editor, choose the original ZIP under Edit urbanKID · Blush. This appears on builds without the deployed theme configured. The package stays in browser memory. This preview does not activate the theme, modify the saved draft, or need a Vercel environment variable. A digest of the immutable store ID controls visibility. Only the exact approved ZIP can load scripts. Run the policy tests with BLUSH_TEST_ZIP pointing to the original archive for offline coverage.

## Private preview

1. In Supabase find the urbanKID row in stores. Confirm the owner and use the row's id, never a seller email, slug or user ID.
2. For local testing put the original urbanKID-Blush.zip in the repository root. Export VITE_URBANKID_STORE_ID in the shell, run node scripts/prepare-brand.mjs and then pnpm dev. The archive and extracted files are ignored by Git.
3. For a hosted preview use a **protected** deployment. Configure VITE_URBANKID_STORE_ID and set the server-only build variable URBANKID_THEME_URL to a signed direct HTTPS download of the unchanged ZIP in private storage. Never commit that URL or prefix it with VITE_. Scope it to trusted builds only. Renew the signed URL before rebuilding if it expires. The build verifies the ZIP digest before extraction. The resulting theme files are public to anyone able to reach that deployment, even before selecting Publish. Keep production unconfigured until launch. Avoid reusing extracted files in unrelated builds.
4. In the assigned store's homepage editor select Private theme → urbanKID · Blush. Leave Show CatShare products off. Save draft. Check desktop, tablet and mobile, navigation, contact drafts, and the layer switch. Use a staging database when testing publishing, since a Vercel preview may share production Supabase. Never publish to the real store during testing.
5. Test a different seller and confirm the selector is absent. Test invalid theme metadata on another seller, a paused store, password gate, and direct product, collection and checkout URLs. With the theme published and products off these commerce routes show the brand home. The switch controls storefront display, not public API permissions, inventory, or independent share links.
6. When ready, check the items already visible in the linked CatShare catalogue before enabling Show CatShare products. Publish to connect Collections to the native CatShare shopping flow. Preview remains brand-only. To restore the regular layout, select Current CatShare layout and publish before removing configuration.

Run node --experimental-strip-types --test scripts/brand-policy.test.mjs with Node 22.13+ and pnpm run build. The original enquiry form opens email or WhatsApp drafts. No backend mail secrets are included. The isolated pages use an iframe, so review search metadata and analytics on the production domain separately.

## Editing

On a Vercel preview open /blush-preview.html with the original approved ZIP. Select a page, then click main content or choose an entry from the content list. Headings with emphasis or line breaks have separate entries. Choose Preview to follow links. Downloads include edited text and compressed replacement images, so keep the JSON private. Local changes disappear when the tab is closed.

In the configured CatShare editor select urbanKID · Blush. Import draft reads the downloaded JSON. Edits are part of the normal store draft and the published layout only changes via Publish. A local ZIP preview has no publishing access. Product visibility is a separate CatShare control and never imported from JSON.

The hero stays first and collections remain visible for navigation. Shared navigation, destinations, form behaviour and bespoke animations are fixed. Content keys follow the approved package's DOM order. Migrate drafts before changing this package's markup. Draft size is limited to approximately 1.5 MB including all photo changes.
