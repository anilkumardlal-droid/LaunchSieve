# Independent GitHub setup

The delivery ZIP includes a Git bundle with main and v1.0.0. After extraction, from the directory containing LaunchSieve.bundle:

```sh
git clone LaunchSieve.bundle LaunchSieve
cd LaunchSieve
git remote remove origin
git tag --list
```

To publish under your own account, use authenticated GitHub CLI after reviewing the files. Check account and Actions usage settings first. These commands create a new public repository and trigger CI. Do not run them in another project.

```sh
gh auth status
gh repo create LaunchSieve --source=. --remote=origin --public --push
git push origin v1.0.0
```

The tag workflow prepares a draft release. Inspect artifacts and approve publication separately. Enable private vulnerability reporting. No production credentials are needed.
