# LeaseWild redesign preview — December 22, 2026

## Scope and release decision
Phase 1 visual and copy preview on staging/leasewild-full-clone ONLY. Baseline: 570f86f8c1aaf094ee6418752301fc0fd41a61ea. This immutable commit is the rollback reference; no database changes, checkout mutation, production branch change or production deployment was made. Founder approval required before production. **NO-GO for production.** Preview deployed successfully to Cloudflare sandbox commit `beb74648a6cf3673445b87af6f9642aa737b7c03`. [Before preview](https://9a6a5bc0.leasewild-sandbox.pages.dev/) · [After preview](https://a3d9bea3.leasewild-sandbox.pages.dev/). Existing December 20 legal review and capture-eligibility regression gate remain unresolved. This report does not supersede those gates.

## Implemented
- Existing LeaseWild heading; new single location/activity search, larger wildlife photo cards, Florida availability from public listing card data, truthful other-state empty state, more prominent list-land CTA, separate hunter/angler and landowner panels.
- Existing account and booking flows preserved; public-safe listing details now include activity, guest limit, questions to confirm with host, cancellation copy and official Florida regulation/license links. Rules not supplied are not represented as permissions. No invented management unit.
- Removed homepage overpromises, visible $1M claim and risk-free marketing from listing recruitment; removed six-month commission-free claim; pricing copy and metadata aligned to existing 20%/80% nightly commission and current no separate guest service fee. Removed optional trip protection advertising from pricing. Removed public roadmap; updated founder roles for Zach and Noah; Aidan Martin listed as co-founder until title confirmed. January 2027 is a target, not guaranteed.
- No new user accounts, listings, ratings or reviews seeded. Actual photographs are illustrative wildlife and outdoors, not property photos.
- Existing sandbox build remains allowlist-based and nonindexed; six local JPEGs and new CSS added.

## Image provenance (public domain)
- lw-deer.jpg: https://commons.wikimedia.org/wiki/File:Adult_white_tailed_deer_buck_odocoileus_virginianus.jpg (USFWS)
- lw-hog.jpg: https://commons.wikimedia.org/wiki/File:Wild_boar_or_wild_pig_sus_scrofa.jpg (Steve Hillebrand/USFWS)
- lw-turkey.jpg: https://commons.wikimedia.org/wiki/File:Wild_turkey.jpg (Gary M. Stolz/USFWS)
- lw-duck.jpg: https://commons.wikimedia.org/wiki/File:Mallard_Drake_(40935385974).jpg (Courtney Celley/USFWS)
- lw-bass.jpg: https://commons.wikimedia.org/wiki/File:Largemouth_Bass_(50090315433).jpg (Sam Stukel/USFWS)
- lw-marsh.jpg: https://commons.wikimedia.org/wiki/File:Driftwood_at_the_Marsh_(1d072d44-9884-45a8-9a4d-e4663fcaf694).jpg (NPS)

## Verified during this pass
- PASS: sandbox artifact built, 50 approved public files; production Supabase project identifier absent from HTML/JS; robots disallow all; image signatures valid.
- PASS: node --test qa/home-discovery.test.cjs (3/3), node --check booking.js and all inline scripts on modified pages, git diff --check.
- PASS: Cloudflare project configuration verified: sandbox domain only, staging branch, sandbox release build command.
- FAIL (pre-existing): consent suite 4/5, admin.html relative consent script reference fails test. Fix/test separately.
- PASS: Desktop cloud browser inspected before and after screenshots; redesigned homepage rendered correctly. Species filter selected Whitetail and showed 4 matching sandbox cards; Orange location search showed 1 matching sandbox card; property detail opened and showed activity, guest limit, official FWC resource links, cancellation details and booking controls; no booking submitted. Florida count showed 9 existing active sandbox records, including pre-existing QA-only synthetic records; count does not represent production inventory. No test data was created or removed.\n- BLOCKED: local real browser (system Chromium executable missing; download returned 403); mobile/WebKit and full user flow not verified. Existing real browser workflow and dedicated test accounts remain the proper integration test path.
- NOT RUN: Stripe test authorization/capture/refunds, 3DS, payout, cancellation/expiry, role/session isolation, messages/notifications, real-account or live backend tests. No financial or customer-data mutation attempted.

## Outstanding requirements
- Founder headshots, Noah full name, Aidan formal title, verified founder biographies, videos and genuine property photography require assets/approval.
- Full landowner/outfitter onboarding wizard with durable drafts and property-rule fields requires a separately tested data contract and migrations; only copy/entry points changed here. Confirm legal, consent and privacy semantics before storing or exposing fields. Actual property-specific rules and management unit are not yet available from the existing public view.
- Expand state landing pages only when genuine state inventory supports them; SEO, mobile consistency, all routes, accessibility and contact form verification need comprehensive QA.
- Legacy cancel.html still uses old cancellation timing and legacy cancellation flow; reconcile with secure server route before launch. Do not imply consistency until verified.
- Review legal, liability, insurance, privacy, waiver, terms and payment language across all pages. Independent legal and commercial insurance review required before launch; no AI-generated content is attorney-approved.
- Resolve prior review capture eligibility, location privacy, tax, payout/refund, and Stripe end-to-end gates; coordinate with ongoing legal risk review.
