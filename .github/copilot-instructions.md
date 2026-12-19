### Mandatory Git & Vercel Deployment Rule

After completing ANY code or UI edit and passing `npm run build` / `git diff --check`:

1. ALWAYS run `git status` and verify the current branch is `main`.
2. ALWAYS stage and commit all changes (`git add . && git commit -m "<clear descriptive message>"`).
3. ALWAYS push directly to GitHub (`git push origin main`).
4. Verify the push succeeded by running `git status` (must show clean / up to date with `origin/main`) and `git log -n 2 --oneline`.
5. Clearly remind the user at the end of the response that the commit has been pushed to `origin/main` and to verify the latest commit hash shows as **Ready** in Vercel Deployments (and to hard refresh if needed).
