# Release preservation and rollback

Production is not released by this commit. Checkout and Connect remain disabled until the critical gates pass.

## Verified preservation evidence

A pre-release logical PostgreSQL archive was encrypted using Windows user DPAPI and saved outside the repository. A full local PostgreSQL restore drill passed, restoring 10 customer accounts, 4 listings and 17 bookings. The manifest records archive checksums. The archive includes public/auth schema and data, storage metadata and migration history; a separate ZIP archive backs up all 44 production listing photos (197,826,040 bytes), with every object and its inventory encrypted using Windows user DPAPI. Each photo was decrypted locally and hash-verified before completion. Managed service configuration and a physical/PITR backup are not included. It must be decrypted by the same Windows user. No synthetic accounts or credentials are included in the archive.

## Before enabling production

1. Refresh the protected production backup and record legitimate changes since the verified snapshot. Inventory and preserve storage objects separately. Verify the restore procedure and retain the current deployed website and Edge Function versions.
2. Validate the additive migrations against the restored production schema. Existing customer bookings stay in their original tables; new reservations use lw_reservations. Do not copy sandbox tables, keys, accounts, documents or fixtures.
3. Provision production-only worker and webhook secrets, Vault URL/token and the verified LIVE Stripe account. Keep lw_release_config.enabled and connect_enabled false during migration and deployment.
4. Confirm Florida tax collection registration or documented applicable treatment, supported tax codes, actual Connect onboarding, TEST authorization release, all portal QA and production hosting/domain access. No placeholder rate or TEST zero-tax configuration may be copied into production.
5. Deploy the verified production artifact and backend, register and verify the live signed webhook and worker schedule, then enable the release only when every gate passes. Do not run synthetic purchases in live mode.

## Operational rollback

The verified current production website is GitHub Pages, with `main` at `/` and custom domain `leasewild.com`; the Cloudflare account has no production domain zone. Do not write `main`. A future gated release may publish the reviewed public artifact to a separate deployment branch and change the Pages source, preserving the domain. Record the previous Pages source and deployed commit before that change. Rollback restores those exact settings and previous artifact. Cloudflare `_headers` does not configure GitHub Pages response headers.

Immediately disable lw_release_config.enabled and connect_enabled, then restore the previous website deployment. Keep the new backend webhook and worker processing existing reservations until every authorization, capture, refund, email and recovery operation reconciles. Disabling checkout must not disable refunds or authorization release. Roll back Edge code only to a version compatible with the additive tables. Preserve lw_reservations and all payment ledgers; do not drop them or reset the database.

A full database restore is disaster recovery, not routine deployment rollback: it would overwrite legitimate customer changes since the snapshot. It requires a fresh incident backup and a reviewed reconciliation of every affected Stripe payment and customer record. Never restore the local drill or synthetic environment into production.
