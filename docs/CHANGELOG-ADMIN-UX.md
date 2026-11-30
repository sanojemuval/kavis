# KAVIS Admin UX improvements

- Navigation order now reorders page IDs and keeps page labels associated with their actual destinations. This fixes the previous mismatch where labels could move while links still pointed to their original page.
- Settings now have page/category dividers and quick-jump chips, a page-order list with move up/down controls, and a map preview.
- Governance profile editor supports email and LinkedIn links; public profile modal shows those links when provided.
- Public contact form failures are now generic; detailed error information stays in the browser console for diagnostics rather than exposing Supabase setup details to visitors.
- Admin Analytics provides a 14-day daily unique visitor chart, summary counters, recent history list, refresh, and clear-history confirmation. Analytics is privacy-minimal and requires migration 0006.
