# Patch set: 0.3.0-rc.1

Covers `@deepseek-ai/dsh` 0.3.0-rc.1, 0.3.0-rc.2, 0.3.0-rc.3 and 0.3.0-rc.4.

Verified against the published tarballs of
`@deepseek-ai/dsh-host-authentication-token` at every one of those versions:
the `processLaunchToken()` body is byte-identical to the 0.2.x line (function
body hash `bfac8f5e8432`) in all four. rc.1 was checked 2026-12-13; rc.2 and
rc.3 were checked 2026-12-16 and rc.4 on 2026-12-20, each pulled in by the
same-versioned `dsh-web-app@<v>` → `dsh-host-authentication-token@<v>`
dependency. rc.4's compiled `lib/index.js` is byte-identical to rc.2's
(50521 bytes), so the set text applies unchanged.
`@deepseek-ai/dsh-client-connection@0.3.0-rc.1` no longer contains the function
at all, so there is exactly one place to patch per install.

| item | value |
|---|---|
| file | `dsh-host-authentication-token/lib/index.js` |
| function anchor | `function processLaunchToken(owner) {` |
| block anchor | `const created = encodeBase64Url(randomBytes(SECRET_BYTES));` + `PROCESS_LAUNCH_TOKENS.set(owner, created);` |
| marker | `/* dsh-web-fixed-token: … */` line inside `patched` |

Upstream provides no configuration for this value, including in rc.4: the
plugin `Config` only has `cookieMaxAgeDays`, `browserLogout`, `logoutRealm` and
`logoutCloseTimeoutMs`, and the package reads no environment variable (zero
`process.env` references in the rc.4 bundle). Hence the text rewrite.

`BrowserAuth.create()` calls `processLaunchToken(processOwner)` once; the token
is then used by `authenticatedUrl()` (the printed `?token=` URL) and by
`tokenMatches()` for `/?token=` and `/connect`. A configured token must not
contain whitespace; `[A-Za-z0-9_-]` is the safe alphabet.

Alpha builds (0.2.3-alpha.*, 0.3.0-alpha.1) are intentionally not covered. They
were checked and use the same file and anchors, so extending coverage later only
needs the version added to `manifest.json`.
