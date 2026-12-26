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
  (func $fungi_checked_mul_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i64)
    (local.set $r (i64.mul (i64.extend_i32_s (local.get $a)) (i64.extend_i32_s (local.get $b))))
    ;; overflow iff the exact i64 product leaves [-2^31, 2^31-1]
    (if (i32.or (i64.lt_s (local.get $r) (i64.const -2147483648)) (i64.gt_s (local.get $r) (i64.const 2147483647))) (then (global.set $__fungi_trap_reason (i32.const 3)) unreachable))
    (i32.wrap_i64 (local.get $r)))

  ;; pure flow: hostFailureNormalizeK3
  (func $hostFailureNormalizeK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "hostFailureNormalizeK3" (func $hostFailureNormalizeK3))

  ;; pure flow: hostFailureCombineK3
  (func $hostFailureCombineK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "hostFailureCombineK3" (func $hostFailureCombineK3))

  ;; pure flow: hostFailureLifecycleK3
  (func $hostFailureLifecycleK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (call $hostFailureNormalizeK3 (local.get $p1))
  )
  (export "hostFailureLifecycleK3" (func $hostFailureLifecycleK3))

  ;; pure flow: hostFailureReasonK3
  (func $hostFailureReasonK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 10)) (i32.const 3)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 10)) (i32.const 1)))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 10)) (i32.const 2))
  )
  (export "hostFailureReasonK3" (func $hostFailureReasonK3))

  ;; pure flow: hostFailureIntentK3
  (func $hostFailureIntentK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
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
  (export "hostFailureIntentK3" (func $hostFailureIntentK3))

  ;; pure flow: hostFailureAdmissionK3
  (func $hostFailureAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    (local $lifecycle i32)
    (local $callerAndMarker i32)
    (local $durable i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $lifecycle (call $hostFailureCombineK3 (call $hostFailureCombineK3 (local.get $p0) (local.get $p1)) (call $hostFailureCombineK3 (local.get $p2) (call $hostFailureCombineK3 (local.get $p3) (local.get $p4)))))
    (local.set $callerAndMarker (call $hostFailureCombineK3 (local.get $p5) (local.get $p6)))
    (local.set $durable (call $hostFailureIntentK3 (local.get $p7) (local.get $p8) (local.get $p9)))
    (call $hostFailureCombineK3 (local.get $lifecycle) (call $hostFailureCombineK3 (local.get $callerAndMarker) (local.get $durable)))
  )
  (export "hostFailureAdmissionK3" (func $hostFailureAdmissionK3))

  ;; pure flow: hostFailureArmK3
  (func $hostFailureArmK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $hostFailureIntentK3 (local.get $p0) (local.get $p1) (local.get $p2))
  )
  (export "hostFailureArmK3" (func $hostFailureArmK3))

  ;; pure flow: hostFailureClearK3
  (func $hostFailureClearK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "hostFailureClearK3" (func $hostFailureClearK3))

  ;; pure flow: hostFailureRecoveryK3
  (func $hostFailureRecoveryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 1))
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
  (export "hostFailureRecoveryK3" (func $hostFailureRecoveryK3))

)