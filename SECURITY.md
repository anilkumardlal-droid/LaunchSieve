# Security policy

Version 1.x accepts security fixes. Use [Report a vulnerability](https://github.com/anilkumardlal-droid/LaunchSieve/security/advisories/new) when available. If unavailable, wait for a verified private channel. Never open a public security issue. Do not publish secrets, reports, or live targets in issues.

## Trust boundary

Only scan authorized, trusted, anonymous, read-only pages. Run as an unprivileged user inside a disposable VM or container with outbound traffic restricted to the approved site. Keep secrets, personal browser profiles and host mounts out of the runner. Browser automation executes the site's JavaScript. Playwright routing and the dummy proxy are defense in depth, not an OS sandbox. Never expose this CLI as a public scan endpoint. Never disable TLS verification. Avoid URLs with sensitive paths and pages where GET or HEAD changes state.

The CLI requires explicit authorization every time. HTTPS/443 only by default. Validates DNS results and pins the first public address for HTTP requests. Checks same origin on redirects and resource requests. Explicit local mode is limited to 127.0.0.1 on high ports, including only the chosen port. No login, credential replay, real submission or vulnerability probes. One client queues at most 110 requests, 150 ms apart, with 8 second deadlines, 4 MB per response and 24 MB total. Use job timeouts and runner memory limits for hostile or large documents. Set independent limits on concurrent jobs.

No raw console strings, form values, cookies or response bodies are deliberately logged. Paths use best-effort masking. Hosts, short path segments, metadata hashes, rendered text and image pixels may reveal sensitive data. Screenshots mask input, textarea, editable and data-private elements, with no guarantee of complete redaction. Use --no-images when appropriate. Restrict the output directory, avoid public CI artifacts, and delete reports when done. Browser imports stay in memory, up to 12 reports. Use only trusted report files and local baselines. The dashboard escapes report strings and has a hash-based CSP. Standalone HTML is executable code. Prefer JSON when exchanging data.

Dependency review uses a lockfile and npm audit. A clean advisory result never guarantees safety. Actions use full upstream commit IDs. Verify upstream ownership, release changes and entry points before updating pins. Do not add deployment credentials to scanner jobs.

## Dashboard alpha
The launcher binds a random IPv4 loopback port. Keep the private fragment secret. Every API call checks its host, origin, JSON content type and per-launch header token. This does not defend against malware, extensions or other processes with local access. Do not tunnel or reverse proxy the server. No remote credentials are collected. A single worker processes at most 200 pages sequentially with a 10–30 minute hard deadline, a 512 MiB JS heap setting and per-page request budgets. Browser memory needs OS limits. The disk preflight is separate. Delete unneeded runs. The public UI has no fixture or write mode. Isolated CLI workflows use synthetic values only. A path denylist cannot determine what a site does on GET.

The Windows preview is unsigned. Verify its checksum and trust the release source before installation. Never bypass operating system warnings. The included Node runtime and open Chromium snapshot receive updates only with a replacement build. Avoid hostile pages. The per-user local server can be stopped with Exit LaunchSieve. Network and browser isolation remain defense in depth.

## Frozen alpha.3 development source

Use low-memory operation by clearing Capture screenshots. The worker limits Chromium renderer processes and V8 heap in this mode. These are hints and per-process limits. There is no system-wide quota. Store local reports only in an owner-controlled folder, never a shared directory. New jobs stop at a preflight threshold of 1 GiB of stored reports or 256 MiB of free space. The app never removes old completed reports automatically. Do not attach HTML, JSON or images publicly. The optional History diagnostics export contains only a schema version, elapsed milliseconds and counts.

Public JSON access is off by default. A second permission is required for a fixed public HTTPS GET. No credentials, queries or redirect following. Browser fetches may occur on each scanned page. The returned data can be read by scripts on the approved page. Allow only data intended to be public. The 512,000 byte JSON acceptance limit applies after transport buffering.

Dependency inventory is produced by npm sbom in CycloneDX format. The npm inventory excludes Node, the browser and the installer toolchain. The Windows package includes separate runtime notices and browser digest. Use an independently verified checksum for manual updates. Never run unknown report HTML. Local report validation is not a security boundary against a compromised account.
