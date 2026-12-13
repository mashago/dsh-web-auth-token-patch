// Patch set: the 0.2.x release-candidate line (0.2.0-rc.1 .. 0.2.2-rc.5)
//
// In this era `processLaunchToken()` is compiled into the dsh-client-connection
// bundle. The function and both statement blocks are byte-identical across all
// twelve 0.2.x rc builds (checked 2026-12-13 against the published tarballs),
// so one set covers the whole line. Alpha and pre-0.2 builds are not covered.
//
// `original` is what dsh ships, `patched` is what this tool writes. `variants`
// are shapes written by older tooling; they are recognized so `apply` can
// upgrade them and `revert` can still restore `original`.

export const rewrites = [
  {
    id: 'fixed-token',
    file: 'dsh-client-connection/lib/index.js',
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
        // Pre-2026-12 shape written by this tool: no marker line, and it read a
        // second environment variable as a fallback. Kept only so an
        // installation patched that way can still be upgraded or reverted.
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
