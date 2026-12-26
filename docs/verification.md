# Release verification · 1.0.0

Test host: Linux, Node 24.24, npm 11, playwright-core 1.66.1. The Playwright CDN browser download did not complete on this runner. Tests used CHROME_PATH with Chromium 158.0.8127.0 supplied separately by @sparticuz/chromium 158.0.1. No browser binary is bundled.

Clean installation with npm ci --ignore-scripts, followed by npm test passed all six tests. The intentionally regressed fixture produced seven errors and fifteen warnings including desktop/mobile repeats. The baseline produced zero errors and two warnings. See the evidence directory in the distribution ZIP for actual report files and the run log. Counts and times vary by browser. The test checks HTTP redirect and 404 responses, blocking a cross-origin redirect, desktop/mobile exceptions, overflow, visual comparison, policy flags, detached forms, axe, SEO, report filters, theme, JSON import, HTML re-export, injection escaping, API authorization and CLI exit codes. Dashboard horizontal overflow was checked at 320, 390, 768 and 1440 px.

The packed tarball was installed in a second empty folder. Its executable produced a local scan and three reports with screenshots disabled. npm audit returned zero known advisories at check time. This is not a security certification.

Remaining verification: public HTTPS owner environment, certificate expiration against a real server, live GitHub runners, operating systems beyond Linux and full manual accessibility review. The local fixture sends no real email, credentials or payments. A public GitHub release has not been issued.
