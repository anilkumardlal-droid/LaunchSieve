# LaunchSieve — Test Before You Launch.

**Feature freeze** · No public beta. [Testing guide and known issues](https://github.com/anilkumardlal-droid/LaunchSieve/blob/workbench-1.1/docs/beta.md) · [Report privately](https://github.com/anilkumardlal-droid/LaunchSieve/security/advisories/new).

Local-first Open Source Deployment QA & Regression Testing Software · **Unreleased 1.1.0-alpha.3 workbench**. [Windows alpha.2](https://github.com/anilkumardlal-droid/LaunchSieve/releases/tag/v1.1.0-alpha.2) is limited to 40 pages. It does not include the newer reports, review hints or copy prompts. See [API, validation and benchmarks](docs/validation.md).

A deployment QA engine and offline report viewer for sites you own. Compare a preview with a deployed page without uploading scan data to a service. MIT · Node 24 recommended.

[Official site](https://launchsieve.pages.dev/) · [Stable 1.0.0](https://github.com/anilkumardlal-droid/LaunchSieve/releases/tag/v1.0.0) · [Audit](AUDIT.md)

## Windows x64 preview

The standalone installer is a **prerelease**. Get the matching Setup.exe and SHA256SUMS.txt from [GitHub Releases](https://github.com/anilkumardlal-droid/LaunchSieve/releases). It is unsigned. Verify the file hash before opening. Do not disable Windows protection. Windows 10 build 19041+ and Windows 11 x64 are targets. The automated installation suite uses Windows Server 2025, not either client edition.

Install for your user account. Use the desktop or Start menu shortcut. The launcher starts a private local server and opens the dashboard in your default browser. The package contains Node.js, production libraries and Chromium. The scanner requires network access to the authorized site. Choose Exit LaunchSieve before uninstalling from Windows Settings → Apps. Existing local reports are retained. The build records the Chromium snapshot origin and digest in Browser-source.txt and includes license notices. Use a current build in an isolated account. No automatic updater is included.

## Dashboard alpha

This branch is for evaluation. The stable download still contains the earlier offline viewer. Download this branch as a ZIP and extract to a fresh writable folder. Install Node.js 24 with npm from nodejs.org. First launch needs network access for dependencies and the Playwright browser. Use a disposable environment and inspect trusted sources before running.

- Windows 10/11 x64 — double-click LaunchSieve.cmd in the extracted folder. The source launcher needs Node 24. The standalone Setup.exe includes its runtime. Never disable Windows protection.
- macOS — run sh LaunchSieve.command from the extracted folder in Terminal. Follow normal macOS security checks.
- Linux — use sh LaunchSieve.command with the Chromium system libraries installed. See below for the optional system dependency command.
- Keep the terminal open. If browser launch fails, open the printed private address on the same computer. Never share this address. Stop with Ctrl+C. Install updates in a new folder. Delete the folder to uninstall. Reports are separate.

Select New scan, supply an authorized anonymous HTTPS page, choose 1–200 pages and confirm permission. The dashboard groups projects by origin. Stop finishes the current page and exports partial work. Cancel discards the run. History persists under ~/.launchsieve/runs by default. Delete from History to remove local copies. Remove exports separately. Defaults and theme use browser storage for the current local origin, which changes across restarts.

Compare uses a saved baseline and scans the same deployment or a new staging or production URL. Exact pathname hashes match across hosts. New, changed, existing and resolved rows compare category, device and normalized finding title. Inspect difference opens before, current and pixel difference images on demand. Category filters include Security, SEO and Performance when corresponding findings exist. Comparison evidence is saved with new runs even if the baseline is later removed. Incomplete coverage can change findings. Open saved HTML or PDF for side-by-side screenshots, pixel diffs, per-page status chains and recommendations. Keep baseline data until comparison review is complete. Batch JSON embeds per-page reports. It is a different format from a single CLI report.

## Local workflow recipes

Use only disposable HTTP fixtures bound to 127.0.0.1 above port 1023. Save a JSON array such as ["email emailField","password passwordField","click showDetails","visible details"] in steps.json. Run node build/cli.js scan http://127.0.0.1:3000/ --local --authorized --forms --workflow steps.json. Each instruction uses a simple element ID. Up to 15 actions use synthetic text, email or password values, click or assert visible. Network is sealed during actions. Detached form checks inspect login, registration and contact markup. This cannot verify authentication, email delivery, payments or database writes. Do not supply secrets.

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
npm install ./launchsieve-1.1.0-alpha.2.tgz
npx playwright-core install chromium --only-shell
npx launchsieve dashboard
```

The dashboard command starts the local server and opens a private browser link. Replace node build/cli.js in the following examples with npx launchsieve for the installed package.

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

CLI scans one page. Dashboard samples up to 200 pages. Two Chromium viewports, same-origin assets and up to 20 internal link checks (HEAD and selective GET confirmation). No login, signup or form submission, hosted service, vulnerability testing, cross-browser suite or full-site crawl. JS applications depending on third parties or API calls may render incompletely. See docs/architecture.md for comparison rules and coverage. Open SECURITY.md before handling reports.
