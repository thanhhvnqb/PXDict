---
about: All Playwright specs sign in to the single e2eadmin account and spec files
  can run in parallel, so saved account state leaks between tests.
files:
- e2e/smoke.spec.ts
- e2e/admin-upload.spec.ts
- playwright.config.ts
---

## Fact / Constraint

Every spec in e2e/ signs in to the same e2eadmin account on one running stack. Playwright can run spec files in parallel workers, and the desktop and mobile runs can share the same stack. Settings saved on the account (such as uiLang) and open proposals therefore persist into other tests. smoke.spec.ts expects English labels and no saved language. A browser language is selected with test.use({ locale }), because the app follows the browser when uiLang is null. Open proposals count towards the default quota of 3 per user, so a test that creates one also discards it.

## Cause

An earlier Vietnamese test saved uiLang on the shared account, which could break the smoke lookup test. An earlier warned-upload test left its proposal pending.
