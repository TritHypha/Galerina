(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; TS-freeze exception (owner-approved 2026-12-19): trap-reason register for fail-closed i32 overflow
  (global $__fungi_trap_reason (mut i32) (i32.const 0))
  (func $__fungi_trap_reason_get (result i32) (global.get $__fungi_trap_reason))
  (export "__fungi_trap_reason_get" (func $__fungi_trap_reason_get))
  (func $__fungi_trap_reason_clear (global.set $__fungi_trap_reason (i32.const 0)))
  (export "__fungi_trap_reason_clear" (func $__fungi_trap_reason_clear))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_add_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $r)) (i32.xor (local.get $b) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 1)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $b)) (i32.xor (local.get $a) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 2)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i64)
    (local.set $r (i64.mul (i64.extend_i32_s (local.get $a)) (i64.extend_i32_s (local.get $b))))
    ;; overflow iff the exact i64 product leaves [-2^31, 2^31-1]
    (if (i32.or (i64.lt_s (local.get $r) (i64.const -2147483648)) (i64.gt_s (local.get $r) (i64.const 2147483647))) (then (global.set $__fungi_trap_reason (i32.const 3)) unreachable))
    (i32.wrap_i64 (local.get $r)))

  ;; pure flow: lpAndK3
  (func $lpAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lpAndK3" (func $lpAndK3))

  ;; pure flow: lpEvidenceK3
  (func $lpEvidenceK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "lpEvidenceK3" (func $lpEvidenceK3))

  ;; pure flow: lpShapeK3
  (func $lpShapeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "lpShapeK3" (func $lpShapeK3))

  ;; pure flow: lpInputK3
  (func $lpInputK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "lpInputK3" (func $lpInputK3))

  ;; pure flow: lpNormalizeCoefficient
  (func $lpNormalizeCoefficient (param $p0 i32) (param $p1 i32) (result i32)
    (local $reversedStrict i32)
    (local $reversedLower i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const -32))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (local.set $reversedStrict (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p1)))
        (return (local.get $reversedStrict))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (local.set $reversedLower (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p1)))
        (return (local.get $reversedLower))
      )
    )
    (i32.const 2147483647)
  )
  (export "lpNormalizeCoefficient" (func $lpNormalizeCoefficient))

  ;; pure flow: lpNormalizeBound
  (func $lpNormalizeBound (param $p0 i32) (param $p1 i32) (result i32)
    (local $strictUpper i32)
    (local $strictLower i32)
    (local $tightenedLower i32)
    (local $lowerBound i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const -1000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (local.set $strictUpper (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
        (return (local.get $strictUpper))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (local.set $strictLower (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p1)))
        (local.set $tightenedLower (call $fungi_checked_sub_i32 (local.get $strictLower) (i32.const 1)))
        (return (local.get $tightenedLower))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (local.set $lowerBound (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p1)))
        (return (local.get $lowerBound))
      )
    )
    (i32.const 2147483647)
  )
  (export "lpNormalizeBound" (func $lpNormalizeBound))

  ;; pure flow: lpReferenceK3
  (func $lpReferenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "lpReferenceK3" (func $lpReferenceK3))

  ;; pure flow: lpCombineCoefficient
  (func $lpCombineCoefficient (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $weighted i32)
    (local $combined i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -131072))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 131072))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -512))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 512))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 16))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $weighted (call $fungi_checked_mul_i32 (local.get $p1) (local.get $p2)))
    (local.set $combined (call $fungi_checked_add_i32 (local.get $p0) (local.get $weighted)))
    (local.get $combined)
  )
  (export "lpCombineCoefficient" (func $lpCombineCoefficient))

  ;; pure flow: lpCombineBound
  (func $lpCombineBound (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $weighted i32)
    (local $combined i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -2560000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2560000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -10000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 10000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 16))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $weighted (call $fungi_checked_mul_i32 (local.get $p1) (local.get $p2)))
    (local.set $combined (call $fungi_checked_add_i32 (local.get $p0) (local.get $weighted)))
    (local.get $combined)
  )
  (export "lpCombineBound" (func $lpCombineBound))

  ;; pure flow: lpDivideCoefficientK3
  (func $lpDivideCoefficientK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $restored i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -139264))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 139264))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $restored (call $fungi_checked_mul_i32 (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $restored) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpDivideCoefficientK3" (func $lpDivideCoefficientK3))

  ;; pure flow: lpDivideBoundK3
  (func $lpDivideBoundK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $restored i32)
    (local $total i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -2720000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2720000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -10000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 10000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $restored (call $fungi_checked_mul_i32 (local.get $p1) (local.get $p2)))
    (local.set $total (call $fungi_checked_add_i32 (local.get $restored) (local.get $p3)))
    (if (i32.eq (local.get $total) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpDivideBoundK3" (func $lpDivideBoundK3))

  ;; pure flow: lpEntailCoefficientK3
  (func $lpEntailCoefficientK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpEntailCoefficientK3" (func $lpEntailCoefficientK3))

  ;; pure flow: lpEntailBoundK3
  (func $lpEntailBoundK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -10000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 10000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1001))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1001))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpEntailBoundK3" (func $lpEntailBoundK3))

  ;; pure flow: lpContradictionK3
  (func $lpContradictionK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -10000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 10000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpContradictionK3" (func $lpContradictionK3))

  ;; pure flow: lpEvaluate
  (func $lpEvaluate (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $weighted i32)
    (local $combined i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -256000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 256000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -32))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $weighted (call $fungi_checked_mul_i32 (local.get $p1) (local.get $p2)))
    (local.set $combined (call $fungi_checked_add_i32 (local.get $p0) (local.get $weighted)))
    (local.get $combined)
  )
  (export "lpEvaluate" (func $lpEvaluate))

  ;; pure flow: lpSatisfiesK3
  (func $lpSatisfiesK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -288000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 288000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1001))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1001))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpSatisfiesK3" (func $lpSatisfiesK3))

  ;; pure flow: lpViolatesK3
  (func $lpViolatesK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -288000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 288000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1001))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1001))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpViolatesK3" (func $lpViolatesK3))

  ;; pure flow: lpCertificateK3
  (func $lpCertificateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $lpAndK3 (local.get $p0) (call $lpAndK3 (local.get $p1) (call $lpAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "lpCertificateK3" (func $lpCertificateK3))

  ;; pure flow: lpRefuteK3
  (func $lpRefuteK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "lpRefuteK3" (func $lpRefuteK3))

  ;; pure flow: lpAdmitK3
  (func $lpAdmitK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $lpEvidenceK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $lpRefuteK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $lpRefuteK3 (local.get $p1)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "lpAdmitK3" (func $lpAdmitK3))

  ;; pure flow: lpExitK3
  (func $lpExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "lpExitK3" (func $lpExitK3))

)