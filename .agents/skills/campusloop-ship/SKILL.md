---
name: campusloop-ship
description: Takes finished CampusLoop work from the checkout to the live site - checks, commits, one push, deploy watch and a look at the live pages. Use when work is ready to commit, push, deploy or release, or when a deploy failed.
---

# Ship CampusLoop

Pushing `main` deploys campusloop.space through the GitHub Action `deploy.yml` (7 to 10 minutes). Never run `bun run deploy` or `bun run upload` by hand.

## 1. Check (run these at the same time)

```bash
bun run typecheck
bunx eslint src scripts --quiet
bun run check:design
bun run test --shard=1/2
bun run test --shard=2/2
```

Then `bun run build`. It uses webpack and needs about 5 GB of memory. The build is the only check that catches server and client code mixed in one file.

Run `campusloop-ui-check` when a screen changed. Run `bun run test src/lib/guide` when a feature, menu or route changed, and update `src/lib/guide/entries/*.ts` in the same change.

## 2. Commit

- `git status` first. Other people and agents use the same checkout. Add your own files by path, never `git add -A`.
- One commit for each kind of work, with a conventional message (`feat:`, `fix:`, `docs:`, `chore:`).
- The repo is public. No keys, member data, private numbers or `.env` content.

## 3. Push once

```bash
git fetch origin && git log --oneline HEAD..origin/main   # must be empty, else rebase
git push origin main
gh run list --workflow deploy.yml --limit 1
gh run watch <run id> --exit-status
```

A new push cancels the deploy that is running, so do not push again until it has finished. For a commit that only changes skills or docs, put `[skip ci]` in the message, so it does not deploy. Changes to `apps/mobile/**` alone do not deploy.

## 4. Look at the live site

A green run is not proof. Check the pages that changed, and always these:

```bash
for p in / /courses /feeds /sign-in /handler/forgot-password /handler/magic-link-callback; do
  printf '%s %s\n' "$(curl -s -o /dev/null -m 20 -w '%{http_code}' "https://campusloop.space$p")" "$p"
done
```

Every answer must be 200 (or a redirect you expect). The two `/handler` pages are the password reset and email sign-in link: both answered 500 until 2026-12-29, and nobody had opened them to see it.

Cloudflare answers 403 to an automated browser on the live site. Run `scripts/qa/page-audit.mjs` against a local build, and look at the live pages in a normal browser.

## 5. If it breaks

- Failed run: `gh run view <run id> --log-failed`. Fix the cause, then push again.
- Broken live page: `git revert <commit>` and push. No force push.

## Never without the owner's word

`db:push`, `db:migrate`, any `db:seed*`, `db:rollback-500`, `db:backfill-anon`, deleting member data, editing `.env*`, force pushes, and anything that costs money.
