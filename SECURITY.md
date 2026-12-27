# Security policy

Version 1.x accepts security fixes. Use [Report a vulnerability](https://github.com/anilkumardlal-droid/LaunchSieve/security/advisories/new) when available. If unavailable, wait for a verified private channel. Never open a public security issue. Do not publish secrets, reports, or live targets in issues.

## Trust boundary

Only scan authorized, trusted, anonymous, read-only pages. Run as an unprivileged user inside a disposable VM or container with outbound traffic restricted to the approved site. Keep secrets, personal browser profiles and host mounts out of the runner. Browser automation executes the site's JavaScript. Playwright routing and the dummy proxy are defense in depth, not an OS sandbox. Never expose this CLI as a public scan endpoint. Never disable TLS verification. Avoid URLs with sensitive paths and pages where GET or HEAD changes state.

The CLI requires explicit authorization every time. HTTPS/443 only by default. Validates DNS results and pins the first public address for HTTP requests. Checks same origin on redirects and resource requests. Explicit local mode is limited to 127.0.0.1 on high ports, including only the chosen port. No login, credential replay, real submission or vulnerability probes. One client queues at most 110 requests, 150 ms apart, with 8 second deadlines, 4 MB per response and 24 MB total. Use job timeouts and runner memory limits for hostile or large documents. Set independent limits on concurrent jobs.

No raw console strings, form values, cookies or response bodies are deliberately logged. Paths use best-effort masking. Hosts, short path segments, metadata hashes, rendered text and image pixels may reveal sensitive data. Screenshots mask input, textarea, editable and data-private elements, with no guarantee of complete redaction. Use --no-images when appropriate. Restrict the output directory, avoid public CI artifacts, and delete reports when done. Browser imports stay in memory, up to 12 reports. Use only trusted report files and local baselines. The dashboard escapes report strings and has a hash-based CSP. Standalone HTML is executable code. Prefer JSON when exchanging data.

Dependency review uses a lockfile and npm audit. A clean advisory result never guarantees safety. Actions use full upstream commit IDs. Verify upstream ownership, release changes and entry points before updating pins. Do not add deployment credentials to scanner jobs.
