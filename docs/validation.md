# Workbench validation · 27 December 2026

Scope is development source. The [stable CLI](https://github.com/anilkumardlal-droid/LaunchSieve/releases/tag/v1.0.0) and [alpha 2 installer](https://github.com/anilkumardlal-droid/LaunchSieve/releases/tag/v1.1.0-alpha.2) are unchanged. Historical audit notes apply to their named revisions.

## API and boundaries

Use Node 24. Build with `npm ci --ignore-scripts`, `npm run browser` and `npm run build`. For authorized public read-only HTTPS sites, the package exports scan. Use the build path inside a checkout.

```js
import { scan } from "./build/engine.js";
const before = await scan(process.env.AUTHORIZED_PREVIEW, { authorized: true });
const after = await scan(process.env.AUTHORIZED_LIVE, {
  authorized: true, phase: "post", baseline: before
});
console.log(after.status, after.issues);
```

Report schema 1 includes target, time, HTTP status and chain, issues, viewport measurements, PNG evidence when enabled, script hosts, SEO hashes, blocked count and checked links. Exceptions indicate an unverified run. Never accept external baselines without verifying their origin and size. Viewports simulate layouts, not hardware. Public calls reject form actions and workflows. A matching hash of a local recipe lets a failed step be compared with an earlier pass. Only synthetic inputs are supported.

Internal API in build/site.js · crawl(input, onProgress, shouldStop, optionalBaseline) returns a Batch. Input fields are id (local identifier), url, authorized (true), images (boolean) and limit (integer 1–200). Use reportHTML(batch, optionalBaseline) to render. The dashboard forks a worker for deadlines. Direct library calls need their own process isolation and deadline. Private loopback endpoints are not a hosted API. Do not forward them.

### Coverage

One page at a time. Stop after the chosen page count, 35 MB of serialized page data or a soft time budget of 8–25 minutes between pages. Hard worker timeout 10–30 minutes including export can discard a run. Up to 1,000 queued URLs, 500 links per viewport per page, 20 desktop status probes and three children of a sitemap index. HEAD 403/404/405/410/501 gets a read-only GET retry. Each page admits 110 requests including retries, paced 150 ms apart with 8 s timeout, 4 MB per response and 24 MB cumulative transfer threshold. These limits do not cap total Chromium RAM. Start with 3 pages, images off on small machines. Screenshot comparisons require images on both runs.

Changed means a different value under the same normalized finding identity. Existing means unchanged. New requires comparable prior page evidence. Unvisited routes are listed separately. Pixel changes, metadata rewrites and individual timing increases require human review. Readiness hints check visible sample copy, empty links, unresolved simple fragments and buttons lacking obvious labels. They cannot verify listeners, business logic, genuine authentication or delivery. Prompts are built locally. Copying is optional. Review before sharing.

## Security review

Local inspection and fixture tests covered URL and private address rejection, origin-pinned redirects, host/origin/session checks, escaped reports, isolated workflow, no-write checks and comparison gaps. npm audit reported zero known dependency advisories during this run. This is scoped testing, not external assurance. The browser uses routed requests, a nonfunctional proxy for fallback and disabled service workers. On Linux the bundled Playwright launch configuration does not force a sandbox. Run as an unprivileged user in a disposable isolated environment. Never scan untrusted pages or give access to secrets. Resource fetching can trigger unsafe GET behavior. Blocked requests can cause false findings. Screenshots and paths can expose information. Review exports and remove local copies. No AI API, analytics or cloud report store.

### Windows and updates

[Alpha 2 build](https://github.com/anilkumardlal-droid/LaunchSieve/actions/runs/52009975339) used Server 2025. Unsigned. Setup SHA-256 from build log is `623214caddbcb76ee343aa07e2328f6cf0952520902bd2d39b47e15cc4694741`. Match the exact release filename and SHA256SUMS.txt. In PowerShell use Get-FileHash with -Algorithm SHA256. A matching digest alone does not prove publisher identity. Exit the app, back up reports, verify the new package and remove the old preview before a manual upgrade. No background updater. The development pipeline checks the manifest before running setup, repeats installation and checks selected installed binaries before launch and removal. Same-build repair is not a version migration. Do not promote without real Windows 10 and 11 x64 clients, upgrade, rollback and low-memory checks. Builds use a pinned Chromium archive and lockfile, but runner images, Node patch versions and timestamps can vary.

## Measured local fixture

Run `node tests/measure.mjs engine`, then replace engine with playwright or crawl. Node 24.24.0, Chromium 158.0.8127.0, Linux workspace. Each one-page run starts a browser and takes two viewport screenshots. Three timed rounds per implementation. The same four seeded observations were detected every round (JavaScript exception, missing route, invalid fragment, placeholder). A valid endpoint refusing HEAD was classified correctly. No population accuracy estimate. The purpose-written Playwright control checks only these conditions. LaunchSieve additionally runs accessibility, metadata, isolation and paced requests. The timing gap includes that extra work.

| Implementation | Milliseconds | Median | Peak sampled process-tree RSS |
| --- | --- | --- | --- |
| LaunchSieve | 2448, 2552, 2173 | 2448 | 548.9 MiB |
| Custom Playwright | 543, 448, 462 | 462 | 514.5 MiB |

RSS sampled roughly every 100 ms includes shared memory counted multiple times. Runs were not on a dedicated machine. One sitemap crawl rendered 41/41 fixture pages in 58.666 s without images, peak sampled RSS 560.9 MiB. These development measurements preceded final minor edits. No CPU or 4/8 GB client certification.

### Comparator scope

| Tool | Primary workflow and comparison | Evidence |
| --- | --- | --- |
| [Screaming Frog](https://www.screamingfrog.co.uk/seo-spider/tutorials/how-to-compare-crawls/) | GUI crawl comparisons, SEO changes and exports | Documentation |
| [ZAP](https://www.zaproxy.org/docs/docker/baseline-scan/) | Passive baseline reports via a configured security pipeline | Documentation |
| [Lighthouse](https://developer.chrome.com/docs/lighthouse) | Browser or CLI audits for performance, SEO and accessibility | Documentation |
| [Playwright](https://playwright.dev/docs/test-snapshots) | Programmable workflows, assertions and screenshot baselines | Custom local script and docs |
| [Checkly](https://www.checklyhq.com/docs/detect/synthetic-monitoring/playwright-checks/overview/) | Managed recurring Playwright checks and monitoring | Documentation |
| [Percy](https://www.browserstack.com/percy/visual-testing) | Visual snapshots and review of UI differences | Documentation |
| LaunchSieve | Local URL input, staged comparisons, HTML, PDF and JSON | Local tests |

No direct measurements for the other five products, independent usability study or cross-product ranking. The local-first dashboard trades interaction coverage for constrained browsing. Test the full suite with npm test. LAUNCHSIEVE_LIVE=yes opts into the fixed project-owned public site only.
