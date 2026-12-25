// =============================================================================
// TriRegex — types, verdicts, budgets, certificate.
// Ternary verdict vocabulary (Kleene K3 discipline):
//   +1 MATCH        — a match is proven.
//    0 INDETERMINATE — streaming only: not yet decidable; MUST collapse at the
//                      boundary (end-of-stream) — never acted on as "good enough".
//   -1 SECURITY_VETO / NO_MATCH — refused (compile) or proven absent (run).
// Contact hello@trithypha.dev · Apache-2.0.
// =============================================================================
import { policy } from "./_k3.mjs";

export const MATCH = 1;
export const INDETERMINATE = 0;
export const SECURITY_VETO = -1;

export const DEFAULT_BUDGET = {
  maxInstructions: policy.defaultMaxInstructions(),
  maxPatternLength: policy.defaultMaxPatternLength(),
  maxRepetition: policy.defaultMaxRepetition(),
  maxNesting: policy.hostNestingCeiling(),
};
