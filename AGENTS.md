# Agent Instructions

## Git & Worktrees

- **Always sync against `origin/main` first.** Before editing files or starting new work, run `git fetch origin` and check `HEAD` against `origin/main`. Never base new work on a stale local `main`.
- **Use git worktrees instead of switching branches in the root checkout.** Keep the root checkout clean on `main` (fast-forwarded to `origin/main`).
  - When launching a new thread or delegated task for feature work, use a worktree based on `origin/main` (e.g. `workspaceStrategy` / `isolation: "worktree"`).
  - If a session starts in the root checkout on `main` and needs to make edits, create a dedicated worktree off `origin/main` (or ask before modifying the root checkout directly) rather than checking out feature branches in place.
- **Do not overwrite uncommitted changes.** If unexpected dirty files exist, stop and ask before stashing, resetting, or discarding them.

## Project Layout & Verification

- The Next.js application lives in `mars2026/`. Feature guides live in `docs/` (see `README.md`).
- Run checks from `mars2026/` after changes:
  - `npm test`
  - `npm run lint`
  - `npm run build`
