# Prelaunch sprint — December 22, 2026

Scope: staging/leasewild-full-clone and isolated Cloudflare sandbox. No production deployment, DB mutations or payment actions.

- Removed unsupported insured-access marketing and unsupported acreage totals; corrected standard commission copy to 20% / 80% on nightly rate.
- Read-only production data check: two active listing records in Florida, both Under 50 acres; exact acreage cannot be calculated. No public review table identified. This is not independent verification of ownership or listing authenticity. Sandbox has nine active records, six explicitly QA-associated, three unclassified; none share the two production listing IDs. Preserve them for ongoing QA, clearly label preview inventory.
- Three-step landowner submission; account verification before uploads; host-editable rules and GMU stored as labeled text in existing public description, not dedicated fields. Unspecified rules confer no permission. Existing API/database remain unchanged.
- Legacy cancellation page no longer directly updates booking rows. Route cancellations to authenticated reservation portal. Copy aligned to existing 72-hour guest cancellation threshold and host cancellation refund terms.
- Sandbox robots meta normalized to noindex,nofollow; robots.txt disallows all. Updated metadata, retained canonical/sitemap from existing release pipeline.
- Local test: 4 property-rule tests passed; 29 scripts and JSON-LD parsed; Python builder compiled. Browser and authenticated booking/refund, onboarding save/reload, reviews eligibility, mobile devices, and production SEO verification are outstanding unless separately recorded.

Release gate: do not promote entire sandbox branch to production. Reconcile approved production changes, verify exact inventory, test complete authenticated workflows, and obtain launch approval.

Follow-up: Public browser smoke checks loaded the homepage, listing browse, cancellation guidance and landowner sign-in redirect. Corrected placeholder legal/support footer links and a pre-existing relative admin consent script path. Actual authenticated landowner submission and mobile viewport checks remain outstanding.

Regression suite: 13/13 tests passed after correcting the consent script path. These are unit/static tests, not live payment or mobile E2E tests.
