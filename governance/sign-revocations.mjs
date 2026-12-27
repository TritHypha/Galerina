#!/usr/bin/env node
// The legacy online re-signing command is disabled.
// This command exits before reading any key, environment file, or registry.
console.error([
  "REFUSED: governance/sign-revocations.mjs is disabled. Nothing was read or changed.",
  "Use the offline issuance tool: packages/fungi/core/revocation-freshness/host/issue.mjs",
  "Complete instructions: packages/fungi/core/revocation-freshness/README.md",
  "",
  "From the Galerina repository root, with a separate existing output directory:",
  '  1. node packages/fungi/core/revocation-freshness/host/issue.mjs draft --root . --out <dir>/revocations.draft.json --days 7 [--revoke <keyId> ...] [--reason <text>]',
  '  2. node packages/fungi/core/revocation-freshness/host/issue.mjs signing-bytes --draft <dir>/revocations.draft.json --out <dir>/revocations.signbytes',
  "  3. Sign the exact signing bytes offline with the pinned Ed25519 root; return a raw 64-byte signature.",
  '  4. node packages/fungi/core/revocation-freshness/host/issue.mjs attach --root . --draft <dir>/revocations.draft.json --signature <dir>/revocations.sig --out <dir>/revocations.signed.json',
  '  5. node packages/fungi/core/revocation-freshness/host/issue.mjs verify --root . --signed <dir>/revocations.signed.json',
  "Only the root holder installs the verified file as governance/revocations.json.",
].join(String.fromCharCode(10)));
process.exitCode = 1;
