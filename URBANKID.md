# Private urbanKID Blush theme

Open Store → Homepage Builder → Theme Hub → urbanKID · Blush → Use Blush. The card requires the assigned store and its authenticated owner. Only the urbanKID owner may edit Blush. Check a non-owner and a second store whenever changing permissions. Access is provisioned in Supabase (private_blush_theme_assignments). The private data and owner IDs stay outside this repository. Keep the store routing list in policy.ts aligned with those assignments. No ZIP picker or theme URL is needed in the builder. Never extract brand files into public builds.

The editor calls catshare_blush_theme with check and editor modes. The published storefront uses published mode. The package is shared read-only, validated before use and becomes readable to visitors when an assigned live store publishes Blush. Only edits are stored in each store's layout. Publish only when ready, including on previews that share a production database.

Products start hidden. Enabling Show CatShare products and publishing links Collections to the store catalogue. Check catalogue visibility first. This switch controls the storefront, not independent share links or inventory. Return to Theme Hub to remove the theme from a draft. The original layout remains underneath.

Run BLUSH_TEST_ZIP=/path/to/original.zip node --test scripts/brand-policy.test.mjs for offline tests. The published enquiry form emails the team. WhatsApp opens a draft when the theme supplies a supported destination.

## Editing

On a Vercel preview open /blush-preview.html with the original approved ZIP. Select a page, then click main content or choose an entry from the content list. Headings with emphasis or line breaks have separate entries. Choose Preview to follow links. Downloads include edited text and compressed replacement images, so keep the JSON private. Local changes disappear when the tab is closed.

In the configured CatShare editor select Use Blush in Theme Hub. Import draft reads the downloaded JSON. Edits are part of the normal store draft and the published layout only changes via Publish. A local ZIP preview has no publishing access. Product visibility is a separate CatShare control and never imported from JSON.

The hero stays first and collections remain visible for navigation. Shared navigation, destinations, form behaviour and bespoke animations are fixed. Content keys follow the approved package's DOM order. Migrate drafts before changing this package's markup. Draft size is limited to approximately 1.5 MB including all photo changes.

## Search and launch

The production middleware reads the public index from Supabase using VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Apply the storefront_search_index migration in each target project. The private CatShare database also has a restricted blush_search_copy RPC, backed by the approved page metadata. Keep that data outside the public repository. Update the private map if page claims, names or routes change.

Verify the active custom domain and publish the approved Blush layout. Only www.urbankid.in activates the brand metadata and the original consent-controlled analytics on embedded brand pages. Leave products disabled until ready. Check the raw response for /muslin and a parent guide, then /robots.txt and /sitemap.xml. Confirm the site in Search Console and submit the sitemap after activation. Preview deployments intentionally suppress indexing.

For other stores the active custom domain takes priority over their CatShare subdomain. The product list is reused in a warm worker for up to 30 seconds. Product and collection HTML and sitemap requests use the selected catalogue and warehouse. The checkout and editor never use this cache for orders or stock. Variable prices are omitted from structured offers.

## Business enquiry delivery

On Vercel previews open /blush-preview.html?enquiry for a form-only test. Submissions there show a local summary. The full brand page retains the theme header, footer and editable heading and replaces the old main content. The WhatsApp button requires an existing direct wa.me or api.whatsapp.com link with a number in the theme. Verify the destination in the full editor before publishing.

The recipient is business@urbankid.in. The email action in the published Business Enquiry form uses the existing homepage API. Other pages, stores and WhatsApp are separate. The old archive opens drafts. Preview form submissions do not send mail.

Before enabling delivery, verify the business inbox and the urbankid.in sender domain in Resend. Apply supabase/migrations/202701020001_urbankid_enquiries.sql to the CatShare project. Set URBANKID_RESEND_API_KEY (sending only) and URBANKID_ENQUIRY_SALT (a private random value) in the Vercel production environment. Keep both server-only. Redeploy and verify the form on www.urbankid.in with the approved theme. Never commit credentials.

The private urbankid_private.enquiries table holds messages and a keyed hash of the client IP for throttling. Review the retention period and privacy notice before activation. An accepted_at value records acceptance by the mail service, not inbox delivery. Check provider delivery logs for bounces. When sending cannot be confirmed the visitor can open a draft and send it manually. No automated mail is sent to visitors.
