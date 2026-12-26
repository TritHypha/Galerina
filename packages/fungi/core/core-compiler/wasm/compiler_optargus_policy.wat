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

  ;; pure flow: oaEvidenceK3
  (func $oaEvidenceK3 (param $p0 i32) (result i32)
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
  (export "oaEvidenceK3" (func $oaEvidenceK3))

  ;; pure flow: oaAndK3
  (func $oaAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "oaAndK3" (func $oaAndK3))

  ;; pure flow: oaAddReason
  (func $oaAddReason (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $k i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1073741823))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1073741824))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (call $fungi_checked_sub_i32 (i32.const 2147483647) (local.get $p3)))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $k (call $oaEvidenceK3 (local.get $p1)))
    (if (i32.eq (local.get $p2) (i32.const -1))
      (then
        (if (i32.eq (local.get $k) (i32.const -1))
          (then
            (return (call $fungi_checked_add_i32 (local.get $p0) (local.get $p3)))
          )
        )
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (if (i32.eq (local.get $k) (i32.const 0))
          (then
            (return (call $fungi_checked_add_i32 (local.get $p0) (local.get $p3)))
          )
        )
        (return (local.get $p0))
      )
    )
    (i32.const 2147483647)
  )
  (export "oaAddReason" (func $oaAddReason))

  ;; pure flow: oaSameK3
  (func $oaSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -100000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -100000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 100000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaSameK3" (func $oaSameK3))

  ;; pure flow: oaShapeK3
  (func $oaShapeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16))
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
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "oaShapeK3" (func $oaShapeK3))

  ;; pure flow: oaDomainK3
  (func $oaDomainK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000))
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
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (if (i32.lt_s (local.get $p0) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.gt_s (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "oaDomainK3" (func $oaDomainK3))

  ;; pure flow: oaVariableK3
  (func $oaVariableK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $oaDomainK3 (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaVariableK3" (func $oaVariableK3))

  ;; pure flow: oaAccumulate
  (func $oaAccumulate (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $term i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -16000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16000000))
      (then
        (return (i32.const 2147483647))
      )
    )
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
    (local.set $term (call $fungi_checked_mul_i32 (local.get $p1) (local.get $p2)))
    (if (i32.gt_s (local.get $term) (i32.const 0))
      (then
        (if (i32.gt_s (local.get $p0) (call $fungi_checked_sub_i32 (i32.const 16000000) (local.get $term)))
          (then
            (return (i32.const 2147483647))
          )
        )
        (return (call $fungi_checked_add_i32 (local.get $p0) (local.get $term)))
      )
    )
    (if (i32.lt_s (local.get $p0) (call $fungi_checked_sub_i32 (i32.const -16000000) (local.get $term)))
      (then
        (return (i32.const 2147483647))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $term))
  )
  (export "oaAccumulate" (func $oaAccumulate))

  ;; pure flow: oaConstraintK3
  (func $oaConstraintK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -100000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 100000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $oaLessEqualK3 (local.get $p0) (local.get $p2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $oaSameK3 (local.get $p0) (local.get $p2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $oaLessEqualK3 (local.get $p2) (local.get $p0)))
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
  (export "oaConstraintK3" (func $oaConstraintK3))

  ;; pure flow: oaLessEqualK3
  (func $oaLessEqualK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "oaLessEqualK3" (func $oaLessEqualK3))

  ;; pure flow: oaObjectiveK3
  (func $oaObjectiveK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaObjectiveK3" (func $oaObjectiveK3))

  ;; pure flow: oaAuditK3
  (func $oaAuditK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $d i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $a (call $oaAndK3 (call $oaEvidenceK3 (local.get $p0)) (call $oaEvidenceK3 (local.get $p1))))
    (local.set $b (call $oaAndK3 (call $oaEvidenceK3 (local.get $p2)) (call $oaEvidenceK3 (local.get $p3))))
    (local.set $c (call $oaAndK3 (call $oaEvidenceK3 (local.get $p4)) (call $oaEvidenceK3 (local.get $p5))))
    (local.set $d (call $oaAndK3 (local.get $a) (local.get $b)))
    (call $oaAndK3 (local.get $d) (local.get $c))
  )
  (export "oaAuditK3" (func $oaAuditK3))

  ;; pure flow: oaEpochK3
  (func $oaEpochK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaEpochK3" (func $oaEpochK3))

  ;; pure flow: oaSplitK3
  (func $oaSplitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaSplitK3" (func $oaSplitK3))

  ;; pure flow: oaSeedsK3
  (func $oaSeedsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaSeedsK3" (func $oaSeedsK3))

  ;; pure flow: oaFreezeK3
  (func $oaFreezeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (call $oaAndK3 (call $oaEvidenceK3 (local.get $p4)) (call $oaEvidenceK3 (local.get $p5)))
  )
  (export "oaFreezeK3" (func $oaFreezeK3))

  ;; pure flow: oaRunsK3
  (func $oaRunsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $oaAndK3 (call $oaEvidenceK3 (local.get $p4)) (call $oaEvidenceK3 (local.get $p5)))
  )
  (export "oaRunsK3" (func $oaRunsK3))

  ;; pure flow: oaCostK3
  (func $oaCostK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaCostK3" (func $oaCostK3))

  ;; pure flow: oaAddCost
  (func $oaAddCost (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 128000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (call $fungi_checked_sub_i32 (i32.const 128000000) (local.get $p1)))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "oaAddCost" (func $oaAddCost))

  ;; pure flow: oaImprovementK3
  (func $oaImprovementK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 128000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "oaImprovementK3" (func $oaImprovementK3))

  ;; pure flow: oaCounterexampleK3
  (func $oaCounterexampleK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const -16000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 16000000))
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.ne (local.get $p2) (local.get $p3))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "oaCounterexampleK3" (func $oaCounterexampleK3))

  ;; pure flow: oaCompositeK3
  (func $oaCompositeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $a (call $oaAndK3 (call $oaEvidenceK3 (local.get $p0)) (call $oaEvidenceK3 (local.get $p1))))
    (call $oaAndK3 (local.get $a) (call $oaEvidenceK3 (local.get $p2)))
  )
  (export "oaCompositeK3" (func $oaCompositeK3))

)