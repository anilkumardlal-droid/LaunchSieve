# LaunchSieve — Test Before You Launch.

Local-first Open Source Deployment QA & Regression Testing Software

**Feature freeze · Closed beta on hold.** This is a preparation guide for 10–20 invited testers. No enrollment, feedback or client certification is implied. Stable 1.0.0 is the CLI. Public preview 1.1.0-alpha.2 has a 40-page cap. Workbench alpha.3 is under review. Do not use an older alpha checksum for a newer file. No public beta file exists.

## English · Windows client setup

1. Use a spare standard account on a backed-up x64 client. Record edition, build (winver), CPU and RAM. Windows Server, a VM and a real laptop are separate categories. Never use client data or production credentials.
2. Wait for a maintainer invitation naming an exact build, commit, SHA-256 and approved link to a specific [LaunchSieve Actions](https://github.com/anilkumardlal-droid/LaunchSieve/actions) artifact or [release](https://github.com/anilkumardlal-droid/LaunchSieve/releases). An Actions login may be required. Expired or mismatched links mean stop. Extract the ZIP first.
3. The Windows preview is **unsigned**. In the extracted folder run `Get-FileHash .\*-Setup.exe -Algorithm SHA256` in PowerShell. Match the entire digest against the independently supplied digest and SHA256SUMS.txt. This verifies file integrity only. If protection blocks installation, stop and report. Never disable protections.
4. Start the verified installer for your user account. No separate Node, Python or browser installation is needed for the standalone build. Launch from Start, then test the desktop shortcut separately. Keep the private local URL out of messages and images.
5. Select New scan. Enter https://launchsieve.pages.dev/ only during an approved pilot, or a read-only public site you own. Choose one page and turn off images for low memory. Leave API access empty. Review the scope before confirming. Check live status and History. Use Exit LaunchSieve to close.
6. For a manual upgrade back up the .launchsieve folder under your profile and exit first. On a test machine verify both packages before trying an approved upgrade. No automatic updater. To uninstall use Settings → Apps → LaunchSieve Preview. Verify both shortcuts are removed and reports retained. Delete only your own test reports deliberately. If upgrade fails, stop, preserve the backup and record the failing stage.

## हिंदी · Windows 10 और 11 x64

1. अलग सामान्य यूज़र खाते में जाँचें। पहले बैकअप लें। Windows का संस्करण, बिल्ड, RAM और CPU लिखें। सर्वर और वास्तविक लैपटॉप के परिणाम अलग रखें।
2. आमंत्रण में बताए गए GitHub बिल्ड, कमिट और SHA-256 का मिलान करें। ZIP निकालें। ऊपर दिए PowerShell आदेश से अंदर के Setup.exe का पूरा हैश जाँचें। यह बिल्ड डिजिटल हस्ताक्षर रहित है। चेतावनी या हैश का अंतर मिलने पर रुकें। सुरक्षा सेटिंग बंद न करें।
3. सेटअप चलाकर Start Menu और डेस्कटॉप शॉर्टकट अलग-अलग जाँचें। स्थानीय डैशबोर्ड का निजी लिंक किसी को न दें। अलग से Node.js या Python नहीं चाहिए।
4. New scan में अपनी अनुमति वाली सार्वजनिक साइट डालें। पहले एक पेज रखें। कम RAM में स्क्रीनशॉट बंद रखें। API का विकल्प खाली छोड़ें। प्रगति और History जाँचें। तुलना के लिए स्क्रीनशॉट दोनों स्कैन में चालू होने चाहिए।
5. अपडेट से पहले Exit LaunchSieve चुनें और प्रोफ़ाइल के .launchsieve फ़ोल्डर की कॉपी रखें। नया पैकेज फिर जाँचें। Windows Settings → Apps से हटाएँ। शॉर्टकट हटने और रिपोर्ट सुरक्षित रहने की पुष्टि करें। समस्या होने पर बैकअप संभालकर रखें।

## Closed pilot protocol

Proposed first cohort of 12, no invitations sent. Aim for three testers each on Windows 10 and 11 at 4 and 8 GB. Include a Lenovo IdeaPad 320-15ISK or equivalent. Include keyboard-only and high-contrast users, a non-developer and a web agency. Do not install on unsupported systems connected to sensitive networks. No payments or data collection.

Record PASS, FAIL, BLOCKED or NOT RUN with build and test date for every row.

- [ ] Verify archive origin, checksum, unsigned warning and installation with Node absent from PATH.
- [ ] Start from both shortcuts. Test focus order, 200% zoom, light and dark themes. Verify no surprise network telemetry.
- [ ] Test all navigation, empty states, invalid URL, missing consent, offline recovery and reconnect. Confirm the dashboard is local.
- [ ] Compare before/after on an approved fixture. Review missing route, broken link, blocked API, failed navigation, screenshot slider, filters, fix prompt, PDF, HTML and JSON.
- [ ] Stop during scan, then cancel another run. Inspect history and browser processes after shutdown. Verify no private data in Diagnostics. Never attach the raw report.
- [ ] Record elapsed time, peak memory, CPU and disk change in Task Manager. Use 1, 3 then 10 pages on a dedicated fixture. Run 50/100/200 only on the controlled lab server. Stop on sustained pressure or instability.
- [ ] In a disposable account simulate a power interruption with a test job. Inspect History on restart. Never try this on important data.
- [ ] Verify repair, upgrade from alpha.2, rollback in an isolated snapshot, removal, preservation of previously saved runs and manual deletion of a disposable run.

## Known issues and release gate

- A read-only URL can still have side effects. Never inspect arbitrary sites. Public scans omit cookies, real authentication, form submission, most third-party resources, streams and arbitrary API calls. Allow one exact, explicitly approved public JSON GET per viewport on each scanned page, no redirects, no query, no forwarded credentials. Cross-origin JSON must allow public CORS. The opt-in must be repeated. Synthetic fixtures do not establish compatibility with real APIs.
- Partial observations are not proof of a fix. Screenshots may capture text. Delayed rendering, animations, browser version, time and fonts can affect results. A skipped route is distinct from a failed attempt. Coverage is bounded.
- Turning off screenshots reduces renderer pressure. It does not enforce a global memory or CPU quota. A per-page watchdog and worker deadline may interrupt exports. There is no guarantee of leak-free operation. History refuses new jobs at 1 GiB or low remaining space, with no automatic deletion. Older incomplete files can require manual review. Only completed pending manifests more than an hour old with all three nonempty exports can be recovered on startup.
- Unsigned software, Windows client evidence, low-RAM hardware and independent security review remain gates. No unattended updates. Stop the pilot on any unexpected write, private data exposure, crash loop or lost report. Preserve evidence privately. Require manual sign-off before distributing a beta or stable version.

## Feedback / प्रतिक्रिया

Use [Issues](https://github.com/anilkumardlal-droid/LaunchSieve/issues/new/choose) only for sanitized non-security bugs. For sensitive matters use private reporting on GitHub. If unavailable, wait for a verified private channel.

Copy this template. Do not include personal identifiers, local paths, URLs, keys, screenshots or report data.

- Build and short commit / संस्करण —
- OS build, physical or VM, RAM, CPU / सिस्टम —
- Test ID and language / जाँच —
- Steps on a disposable fixture / चरण —
- Expected and observed result / अपेक्षित और वास्तविक —
- Severity, reproducibility, recovery / गंभीरता और सुधार —
- Was any data lost? / डेटा का नुकसान —
- Optional numeric summary from History → Diagnostics, reviewed before sharing / वैकल्पिक आँकड़े —
