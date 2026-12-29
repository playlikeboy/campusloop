---
name: campusloop-ui-check
description: Opens CampusLoop pages in a real browser at phone and desktop size, in light and dark, and finds sideways scroll, errors, unnamed buttons, small tap targets and low contrast. Use after any change to a screen, before shipping, and when someone reports a broken or ugly page.
---

# Check CampusLoop screens

Most members are on a phone, so the phone picture decides.

## 1. Run a production build

`next dev` hides problems (slow first load, different CSS order). Build, then serve on this machine only:

```bash
bun run build
bunx next start -H 127.0.0.1 -p 3111
```

Always `127.0.0.1`: the build reads the real database. If other agents edit the checkout at the same time, copy it to a temporary folder first and build there.

## 2. Audit

```bash
node scripts/qa/page-audit.mjs http://127.0.0.1:3111 light / /courses /feeds /explore /sign-up
node scripts/qa/page-audit.mjs http://127.0.0.1:3111 dark  / /courses /feeds /explore /sign-up
```

It prints one line for each page and size, and saves the screenshots. It exits with 1 on sideways scroll, a page error or a failed load. Then **open the screenshots**. The script cannot see bad spacing, cut text or an empty screen.

Always include the page you changed, one course page (`/courses/<slug>`) and one lecture (`/learn/<slug>/<lecture id>`).

## 3. Look for

1. Is the main action visible on a phone without scrolling?
2. Does anything cover the content: banner, popup, two sticky bars?
3. Empty, loading and error states, not only the full page.
4. Long names and long titles.
5. Both themes. Only the tokens in `docs/DESIGN_SYSTEM.md`; `bun run check:design` finds the rest.

## 4. Slow phone

In Chrome DevTools use "Slow 4G" and 4x CPU. The main button must show within 3 seconds and work within 7. If a page got heavier, look for a new import in `src/app/layout.tsx` or a shared layout: code there loads on every page. The sign-in SDK (`@hexclave/next`) belongs only in `/handler` and the sign-in form.

## 5. Clean up

Stop the server you started, by its process id. Test accounts and test posts never go into the production database. Say which screens you did not check, for example signed-in screens.
