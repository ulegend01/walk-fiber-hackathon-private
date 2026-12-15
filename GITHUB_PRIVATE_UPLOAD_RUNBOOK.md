# Private GitHub upload

The sanitized checkout has a configured `origin` pointing to the empty private repository. The original repository and its history remain untouched. The Git bundle contains all local branches and tags. No push has been made.

Before upload, the owner must approve the sanitized repository and its documented fixture-credential exceptions. Confirm the destination is still private and empty. Review the final bundle checksum and branch and tag list.

From the sanitized checkout, after approval only:

```powershell
git remote get-url origin
git branch --list
git tag --list
git push origin feature/walk-1.4-product:refs/heads/feature/walk-1.4-product
git push origin --all
git push origin --tags
```

Verify the remote branch and tag counts and the default branch in GitHub. Keep the repository private. Grant judge access only with separate owner approval. Do not upload the APK, runtime databases, signing keys, recovery archives or raw payment records to GitHub.
