# LaunchSieve — Test Before You Launch.

**Feature freeze** · No public beta. [Testing guide and known issues](https://github.com/anilkumardlal-droid/LaunchSieve/blob/workbench-1.1/docs/beta.md) · [Report privately](https://github.com/anilkumardlal-droid/LaunchSieve/security/advisories/new).

Local-first Open Source Deployment QA & Regression Testing Software · [Website](https://launchsieve.pages.dev/)

| Channel | What you get |
| --- | --- |
| [Stable v1.0.0](https://github.com/anilkumardlal-droid/LaunchSieve/releases/tag/v1.0.0) · this branch | Single-page CLI and offline viewer. The installation steps below apply here. |
| [Windows x64 preview v1.1.0-alpha.2](https://github.com/anilkumardlal-droid/LaunchSieve/releases/tag/v1.1.0-alpha.2) | Unsigned standalone installer with Node and Chromium, local dashboard, up to 40 pages and comparison. Windows Server 2025 tested. Windows 10/11 client verification pending. Verify SHA256SUMS.txt before opening. |
| [Development](https://github.com/anilkumardlal-droid/LaunchSieve/tree/workbench-1.1) | Latest changes and dashboard documentation. Unreleased work is separate from the installer. |

Use only on authorized read-only sites. Review screenshots before sharing. No hosted scanning service.

## Stable CLI

A deployment QA engine and offline report viewer for sites you own. Compare a preview with a deployed page without uploading scan data to a service. MIT · v1.0.0 · Node 24 recommended.

## Install from the source ZIP

Extract the folder, open a terminal there and run:

```sh
npm ci
npm run browser
npm test
```

The tests build the CLI and run an intentionally broken local site. Open the newest report.html in artifacts/test. For build only, use npm run build. Linux runners may need npx playwright-core install --with-deps chromium --only-shell. An alternative is CHROME_PATH pointing to a compatible local Chromium executable. Windows PowerShell example:

```powershell
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

## Install from the packaged tarball

In a clean npm project run:

```sh
npm install ./launchsieve-1.0.0.tgz
npx playwright-core install chromium --only-shell
npx launchsieve dashboard
```

The dashboard command prints the offline viewer path. Open it in a browser and choose report.json. Replace node build/cli.js in the following examples with npx launchsieve for the installed package.

## Compare deployments

Use only your own authorized URLs with read-only GET/HEAD behavior. Read SECURITY.md before running. Replace the reserved example names with your own hosts.

```sh
node build/cli.js scan https://preview.example.org/ --authorized --phase pre --pdf
node build/cli.js history
node build/cli.js scan https://www.example.org/ --authorized --phase post --baseline .launchsieve/RUN-ID/report.json --pdf
```

Use the actual timestamp printed by history for RUN-ID. Each run writes report.json and standalone report.html in .launchsieve. Add --out folder to change location. Open multiple JSON files for session history. Filter findings, expand a fix, inspect before/after and pixel differences, or print the currently filtered findings. Full CLI PDF includes all findings.

For a disposable local fixture only:

```sh
node build/cli.js scan http://127.0.0.1:3000/ --authorized --local --forms
```

Use --no-images to omit screenshots. Optional --config file.json accepts {"phase":"pre","failOn":"error","screenshots":false}. Explicit CLI options override config. --fail-on error (default), warning or never controls the exit gate. Exit 0 means the gate allowed the run, 1 indicates findings beyond the threshold, 2 indicates execution failure. Warnings may include incomplete checks. Inspect them. The software never approves a release on your behalf.

## Reusable engine

```js
import { scan } from 'launchsieve'
const report = await scan('https://preview.example.org/', {authorized:true, screenshots:false})
console.log(report.status, report.issues.length)
```

## CI and deployment

CI tests a local fixture on pushes and pull requests. A v-prefixed tag creates a draft release if the workflow has permission. For manual comparison, configure trusted repository variables QA_BASELINE_URL and QA_CANDIDATE_URL and run Compare authorized deployments on the default branch. Use only public, nonsensitive test pages since repository readers may access artifacts. No npm publishing. For Cloudflare Pages, build with npm ci && npm run build and copy only build/index.html to a separate static output directory.

## Limits

One page, two Chromium viewports, same-origin assets and up to 20 internal HEAD checks. No login, signup or form submission, persistence service, vulnerability testing, cross-browser suite or full-site crawl. JS applications depending on third parties or API calls may render incompletely. See docs/architecture.md for comparison rules and coverage. Open SECURITY.md before handling reports.
