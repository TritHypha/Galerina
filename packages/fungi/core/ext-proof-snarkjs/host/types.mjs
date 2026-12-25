// =============================================================================
// Galerina — ext-proof-snarkjs — Type definitions
//
// The ProverBackend interface that the compiler core expects.
// Core never imports snarkjs directly — the prover is injected via this plug-in API.
//
// Phase 1: GalerinaSnarkjsProver implements ProverBackend using a cryptographically-
// grounded sha256 seal structured as a pre-ceremony Groth16 placeholder.
// Phase 2: Replace with real snarkjs.groth16.fullProve() once .zkey is available.
// =============================================================================
export {};
