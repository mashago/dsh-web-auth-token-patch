// Patch set: @deepseek-ai/dsh 0.3.0-rc.1
//
// The browser-authentication provider refactor (upstream commit 71753fdf91)
// moved `processLaunchToken()` out of dsh-client-connection into the new
// dsh-host-authentication-token package. The statements themselves did not
// change, so this set carries the same blocks as sets/0.2.0-rc.1 with a new
// `file`. It is a deliberate copy: editing one era must not silently change
// another.

export const rewrites = [
  {
    id: 'fixed-token',
    file: 'dsh-host-authentication-token/lib/index.js',
    functionAnchor: 'function processLaunchToken(owner) {',
    original: [
      '\tconst created = encodeBase64Url(randomBytes(SECRET_BYTES));',
      '\tPROCESS_LAUNCH_TOKENS.set(owner, created);',
    ].join('\n'),
    patched: [
      '\t/* dsh-web-fixed-token: DSH_WEB_AUTH_TOKEN overrides the random launch token */',
      '\tconst configured = process.env.DSH_WEB_AUTH_TOKEN;',
      '\tconst created = configured !== void 0 && configured !== ""',
      '\t\t? configured',
      '\t\t: encodeBase64Url(randomBytes(SECRET_BYTES));',
      '\tPROCESS_LAUNCH_TOKENS.set(owner, created);',
    ].join('\n'),
    variants: [
      {
        // Pre-2026-12 shape written by this tool: no marker line. Kept only so
        // an installation patched that way can be upgraded or reverted.
        id: 'legacy',
        block: [
          '\tconst configured = process.env.DSH_WEB_AUTH_TOKEN ?? process.env.DSH_WEB_TOKEN;',
          '\tconst created = configured !== void 0 && configured !== ""',
          '\t\t? configured',
          '\t\t: encodeBase64Url(randomBytes(SECRET_BYTES));',
          '\tPROCESS_LAUNCH_TOKENS.set(owner, created);',
        ].join('\n'),
      },
    ],
  },
]
