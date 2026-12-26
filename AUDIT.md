# 1.0.0 review and release gates

Audited the local release tree with the published CI correction (upstream 7d17578). The local Git history has a different root. Scope covers scanner, network, comparison, forms, packaging, viewer, workflows, docs and tests. This is a source review and controlled rerun, not an independent security certification.

* Blocker for general use — dashboard prints a file path, has no jobs or persistent project service. CLI history lists directories. Browser imports are transient. No bundled runtime or native installation test.
* High — each run renders only one document. Up to 20 desktop links get HEAD. A 405 does not prove breakage. XML checks syntax without visiting locations. Administrative and stateful GET routes remain a risk. Never scan arbitrary sites.
* High — browser executes target JS. DNS pinning and proxy routing reduce risk but do not replace process isolation. Pending requests can queue after errors. No global deadline. A service must require an unguessable session, exact host and origin, explicit permission and hard cancellation. Keep loopback fixtures outside the public UI.
* High — visual baselines decode trusted PNGs. No defensible generic guarantee of redaction. Reports contain screenshots and hostnames. Do not store credentials or publish reports by default.
* Medium — no set difference of findings, no coverage report, no explicit image failures. Performance includes interception delays. Form checks inspect detached controls only. HEAD and third-party isolation can create false positives.
* Medium — both workflows use Node 20 actions. Release flow creates a draft on tag push, not a quality approval. Published v1.0.0 stays unchanged.
* Evidence — six original tests passed with Chromium 138 fallback after the system wrapper lacked its binary and the browser CDN was unavailable. npm audit returned zero known advisories. Neither proves production safety.

Require fresh-install checks on actual Windows, Linux and macOS, authorized live HTTPS review, cancellation and privacy checks, accessibility and manual workflow review before promoting a stable build. Do not collect real login details.

## Alpha implementation
src/dashboard.ts owns loopback sessions, exports and job supervision. src/job.ts runs one isolated child per job. src/site.ts owns discovery, comparison and portable reports. public/desk.* is the local UI. The static website directory contains no scan API or user reports. Existing docs/architecture.md describes the 1.0 engine. This addendum supersedes its viewer-only description on this branch.

The queue deduplicates URLs, caps discovery at 250, reads a root sitemap urlset (first 200 entries) and follows HTML destinations from up to 20 eligible desktop HEAD checks per page. Nested indexes, auth walls and query routes are outside coverage. No guarantee of complete discovery. Use only where every in-scope page is authorized. The scanner checks robots directives as findings, not crawl permission. Batches limit serialized results to about 35 MB before export. Severity is a triage convention, not a security score.

## Alpha 2 delta
The dashboard reads up to three same-origin child sitemaps from a root index. A run stops at 40 pages or earlier limits. Up to 100 eligible links can contribute to discovery per document. Queries, credential paths and off-origin redirects are excluded. The serialized size counter now adds each page once. Screenshots are requested one viewport at a time. The result preserves change classifications when deleting a baseline. Accessibility counts, runtime counts and overflow amounts are normalized for comparison. A changed title outside the supported patterns can still create a new and resolved pair. Security comparisons are passive observations of the rendered page, cookies and response headers.

The Windows job installs the generated AMD64 executable in an ephemeral Server 2025 account, inspects shortcuts, invokes the packaged launcher with system Node removed from PATH, checks the local authorization boundary, scans the project homepage and verifies exports and uninstallation. This does not exercise desktop Windows client editions, physical low-memory devices, interactive wizard accessibility or SmartScreen reputation. Runtime measurements are specific to the CI runner.
