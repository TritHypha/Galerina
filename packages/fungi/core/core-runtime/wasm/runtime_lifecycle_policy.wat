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

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: bitIfNe1
  (func $bitIfNe1 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p1) (i32.const 32))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const 0)
  )
  (export "bitIfNe1" (func $bitIfNe1))

  ;; pure flow: bitIfEq1
  (func $bitIfEq1 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p1) (i32.const 32))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const 0)
  )
  (export "bitIfEq1" (func $bitIfEq1))

  ;; pure flow: bitIfGtI64
  (func $bitIfGtI64 (param $p0 i64) (param $p1 i64) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p2) (i32.const 32))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (i32.const 0)
  )
  (export "bitIfGtI64" (func $bitIfGtI64))

  ;; pure flow: bitIfLtI64
  (func $bitIfLtI64 (param $p0 i64) (param $p1 i64) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p2) (i32.const 32))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (i32.const 0)
  )
  (export "bitIfLtI64" (func $bitIfLtI64))

  ;; pure flow: bitIfGeI64
  (func $bitIfGeI64 (param $p0 i64) (param $p1 i64) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p2) (i32.const 32))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (i32.const 0)
  )
  (export "bitIfGeI64" (func $bitIfGeI64))

  ;; pure flow: fastPathLeaseVerdictK3
  (func $fastPathLeaseVerdictK3 (param $p0 i64) (param $p1 i64) (param $p2 i64) (param $p3 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (if (result i32) (i64.lt_s (local.get $p0) (i64.const 0)) (then (i32.const 1)) (else (i64.le_s (local.get $p1) (local.get $p0)))) (then (i32.const 1)) (else (i64.lt_s (local.get $p2) (i64.const 0)))) (then (i32.const 1)) (else (i64.le_s (local.get $p3) (i64.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (call $fungi_checked_sub_i64 (local.get $p1) (local.get $p0)) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p2) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "fastPathLeaseVerdictK3" (func $fastPathLeaseVerdictK3))

  ;; pure flow: fastPathInvalidationMask
  (func $fastPathInvalidationMask (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i64) (param $p5 i32) (param $p6 i32) (result i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $b2 i32)
    (local $b3 i32)
    (local $b4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p6) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 63))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b0 (call $bitIfNe1 (local.get $p0) (i32.const 1)))
    (local.set $b1 (call $bitIfGtI64 (call $fungi_checked_sub_i64 (local.get $p2) (local.get $p1)) (local.get $p4) (i32.const 2)))
    (local.set $b2 (call $bitIfLtI64 (local.get $p3) (local.get $p1) (i32.const 4)))
    (local.set $b3 (call $bitIfGeI64 (local.get $p3) (local.get $p2) (i32.const 8)))
    (local.set $b4 (call $bitIfEq1 (local.get $p5) (i32.const 16)))
    (if (i32.lt_s (local.get $b0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b2) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b3) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b4) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (local.get $b0) (local.get $b1)) (local.get $b2)) (local.get $b3)) (local.get $b4)) (call $fungi_checked_mul_i32 (local.get $p6) (i32.const 32)))
  )
  (export "fastPathInvalidationMask" (func $fastPathInvalidationMask))

  ;; pure flow: aiSensitivityAllowedK3
  (func $aiSensitivityAllowedK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 3))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p1) (i32.const -1)) (then (i32.const 1)) (else (i32.gt_s (local.get $p1) (i32.const 3))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "aiSensitivityAllowedK3" (func $aiSensitivityAllowedK3))

  ;; pure flow: awaitRunningTaskDecisionCode
  (func $awaitRunningTaskDecisionCode (param $p0 i64) (param $p1 i64) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (if (i32.eq (local.get $p4) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p2) (i32.const 1)) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 0)) (then (i32.eq (local.get $p3) (i32.const 0))) (else (i32.const 0))) (then (if (result i32) (i32.eq (local.get $p4) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p4) (i32.const 2))))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "awaitRunningTaskDecisionCode" (func $awaitRunningTaskDecisionCode))

  ;; pure flow: awaitCancelIntentCode
  (func $awaitCancelIntentCode (param $p0 i64) (param $p1 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "awaitCancelIntentCode" (func $awaitCancelIntentCode))

  ;; pure flow: receiptCauseToKindCode
  (func $receiptCauseToKindCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 2))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "receiptCauseToKindCode" (func $receiptCauseToKindCode))

  ;; pure flow: receiptSequenceReasonCode
  (func $receiptSequenceReasonCode (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (if (result i32) (i64.le_s (local.get $p2) (i64.const 0)) (then (i32.const 1)) (else (i32.lt_s (local.get $p3) (i32.const 0)))) (then (i32.const 1)) (else (i32.le_s (local.get $p4) (i32.const 0))))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.le_s (local.get $p1) (i64.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (if (i64.le_s (local.get $p2) (local.get $p1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "receiptSequenceReasonCode" (func $receiptSequenceReasonCode))

  ;; pure flow: receiptSequenceAdmitK3
  (func $receiptSequenceAdmitK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i32) (param $p4 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $receiptSequenceReasonCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $code) (i32.const 1))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $code) (i32.const 2))
      (then
        (return (i32.const -1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "receiptSequenceAdmitK3" (func $receiptSequenceAdmitK3))

  ;; pure flow: isolatedSpecBoundsVerdictK3
  (func $isolatedSpecBoundsVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.le_s (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.le_s (local.get $p3) (i32.const 0)))) (then (i32.const 1)) (else (i32.le_s (local.get $p5) (i32.const 0)))) (then (i32.const 1)) (else (i32.le_s (local.get $p7) (i32.const 0)))) (then (i32.const 1)) (else (i32.lt_s (local.get $p8) (local.get $p7))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (local.get $p1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.le_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p2) (local.get $p3))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.le_s (local.get $p4) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p4) (local.get $p5))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p6) (local.get $p7)) (then (i32.const 1)) (else (i32.gt_s (local.get $p6) (local.get $p8))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isolatedSpecBoundsVerdictK3" (func $isolatedSpecBoundsVerdictK3))

  ;; pure flow: governedSeamBindVerdictK3
  (func $governedSeamBindVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p1) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (local.get $p2) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "governedSeamBindVerdictK3" (func $governedSeamBindVerdictK3))

  ;; pure flow: governedExecutorStepVerdictK3
  (func $governedExecutorStepVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (local.get $p1) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (local.get $p2) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (local.get $p3) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "governedExecutorStepVerdictK3" (func $governedExecutorStepVerdictK3))

)