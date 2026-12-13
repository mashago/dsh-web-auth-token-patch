# Patch set: 0.2.0-rc.1

Covers the whole 0.2.x release-candidate line: `0.2.0-rc.1`, `0.2.0-rc.2`,
`0.2.1-rc.1` … `0.2.1-rc.5`, `0.2.2-rc.1` … `0.2.2-rc.5` (12 versions).

Verified 2026-12-13 against the published tarballs of
`@deepseek-ai/dsh-client-connection` at every one of those versions:
`processLaunchToken()` is byte-identical in all twelve (function body hash
`bfac8f5e8432`). Each dsh release pulls the same-versioned bundle
(`dsh-web-app@<v>` → `dsh-client-connection@<v>`), so the mapping is exact.

| item | value |
|---|---|
| file | `dsh-client-connection/lib/index.js` |
| function anchor | `function processLaunchToken(owner) {` |
| block anchor | `const created = encodeBase64Url(randomBytes(SECRET_BYTES));` + `PROCESS_LAUNCH_TOKENS.set(owner, created);` |
| marker | `/* dsh-web-fixed-token: … */` line inside `patched` |

The function keeps a `WeakMap` fast path above the anchored block:

```js
function processLaunchToken(owner) {
	const existing = PROCESS_LAUNCH_TOKENS.get(owner);
	if (existing !== void 0) return existing;
	const created = encodeBase64Url(randomBytes(SECRET_BYTES));   // ← replaced
	PROCESS_LAUNCH_TOKENS.set(owner, created);                     // ← replaced
	return created;
}
```

The patch keeps that structure: the first call stores the configured token, and
later calls return it from the `WeakMap` unchanged.

Alpha builds (0.1.x, 0.2.x-alpha, 0.2.3-alpha) are intentionally not covered.

The patch reads `DSH_WEB_AUTH_TOKEN` only.

Recognized foreign shape (upgraded by `apply`, restorable by `revert`):

- `legacy` — written by this tool before 2026-12: no marker line, and it also
  accepted a second environment variable as a fallback. Recognized only so an
  installation patched that way can be migrated without reinstalling dsh.
