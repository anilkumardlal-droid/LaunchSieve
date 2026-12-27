# Security policy

Version 1.x accepts security fixes. Use private vulnerability reporting on the project repository once enabled. Until then contact the maintainer privately. Do not publish secrets, reports, or live targets in issues.

## Trust boundary

Only scan authorized, trusted, anonymous, read-only pages. Run as an unprivileged user inside a disposable VM or container with outbound traffic restricted to the approved site. Keep secrets, personal browser profiles and host mounts out of the runner. Browser automation executes the site's JavaScript. Playwright routing and the dummy proxy are defense in depth, not an OS sandbox. Never expose this CLI as a public scan endpoint. Never disable TLS verification. Avoid URLs with sensitive paths and pages where GET or HEAD changes state.

The CLI requires explicit authorization every time. HTTPS/443 only by default. Validates DNS results and pins the first public address for HTTP requests. Checks same origin on redirects and resource requests. Explicit local mode is limited to 127.0.0.1 on high ports, including only the chosen port. No login, credential replay, real submission or vulnerability probes. One client queues at most 110 requests, 150 ms apart, with 8 second deadlines, 4 MB per response and 24 MB total. Use job timeouts and runner memory limits for hostile or large documents. Set independent limits on concurrent jobs.

No raw console strings, form values, cookies or response bodies are deliberately logged. Paths use best-effort masking. Hosts, short path segments, metadata hashes, rendered text and image pixels may reveal sensitive data. Screenshots mask input, textarea, editable and data-private elements, with no guarantee of complete redaction. Use --no-images when appropriate. Restrict the output directory, avoid public CI artifacts, and delete reports when done. Browser imports stay in memory, up to 12 reports. Use only trusted report files and local baselines. The dashboard escapes report strings and has a hash-based CSP. Standalone HTML is executable code. Prefer JSON when exchanging data.

Dependency review uses a lockfile and npm audit. A clean advisory result never guarantees safety. Review and pin Actions to reviewed commit hashes before high-trust CI use. Do not add deployment credentials to scanner jobs.

## Dashboard alpha
The launcher binds a random IPv4 loopback port. Keep the private fragment secret. Every API call checks its host, origin, JSON content type and per-launch header token. This does not defend against malware, extensions or other processes with local access. Do not tunnel or reverse proxy the server. No remote credentials are collected. A single worker processes at most 200 pages sequentially with a 10–30 minute hard deadline, a 512 MiB JS heap setting and per-page request budgets. Chromium memory and cumulative disk usage are not capped by those settings. Delete unneeded runs. The public UI has no fixture or write mode. Isolated CLI workflows use synthetic values only. A path denylist cannot determine what a site does on GET.

The Windows preview is unsigned. Verify its checksum and trust the release source before installation. Never bypass operating system warnings. The included Node runtime and open Chromium snapshot receive updates only with a replacement build. Avoid hostile pages. The per-user local server can be stopped with Exit LaunchSieve. Network and browser isolation remain defense in depth.
