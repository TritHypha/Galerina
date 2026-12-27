# @galerina/incremental-compile

Slice 86 — Zero-trust content-addressed incremental compilation and selective test rerun gate (Blood Recommendation #4).

## Security model (Kleene K3)
- **Sound content-addressed cache keys (`FUNGI-INC-001`)**: length-framed, variant-tagged, domain-separated SHA-256 over canonical source hash, strictly ascending tracked dependency reads (including negative/absent reads), pinned compiler digest, current security policy digest, and allowlisted backend target. File timestamps are never authoritative.
- **No cached authorization (`FUNGI-INC-002`)**: any cache entry carrying cached authorization verdicts, stored `VerifiedUnit` tokens, or stored capability grants is denied (`-1`) immediately.
- **Cryptographic artifact integrity (`FUNGI-INC-003`)**: constant-time cache key match, recomputed GIR and WASM SHA-256 digests, artifact envelope digest verification, and zero-import WASM enforcement.
- **Mandatory current security recheck (`FUNGI-INC-004`)**: every reused artifact must still pass current governance/import/plugin/call-ABI checks, GIR/GIR v2 invariants, fresh post-optimization GIR v2 validation, and fresh process-HMAC `VerifiedUnit` minting.
- **Bounded outside-checkout storage (`FUNGI-INC-005`)**: deterministic size-bounded pruning (`maxEntries`, `maxEntryBytes`, `maxTotalBytes`) and refusal of disk cache paths inside a Git checkout.
- **Selective test reruns & warm-vs-clean parity**: maps defined flows to reaching tests so only impacted tests need rerunning after edits, while verifying byte-identical output against clean rebuilds.
