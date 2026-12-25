// core-network.mjs — zero-legacy ESM host adapter surface for @galerina/core-network.
//
// All pure certificate admission, telemetry feedback, CORS/inbound guards, IPv4/IPv6 SSRF
// egress classification, defensive controls, webhook bounds/HMAC-token/freshness/replay,
// network policy governance, runtime HTTP/TLS/capability/audit validation, and byte-level
// token validation execute inside the 8 compiled zero-import .wasm modules built from
// packages/fungi/core/core-network/src/*.fungi.

export { wasm } from "./_k3.mjs";
export * from "./cert-gate.mjs";
export * from "./egress-guard.mjs";
export * from "./cors-inbound.mjs";
export * from "./defensive-controls.mjs";
export * from "./webhook.mjs";
export * from "./policy-and-runtime.mjs";
