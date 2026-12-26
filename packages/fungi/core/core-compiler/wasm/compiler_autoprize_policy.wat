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

  ;; pure flow: apEvidenceK3
  (func $apEvidenceK3 (param $p0 i32) (result i32)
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
  (export "apEvidenceK3" (func $apEvidenceK3))

  ;; pure flow: apAndK3
  (func $apAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "apAndK3" (func $apAndK3))

  ;; pure flow: apAddReason
  (func $apAddReason (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (local.set $k (call $apEvidenceK3 (local.get $p1)))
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
  (export "apAddReason" (func $apAddReason))

  ;; pure flow: apUlpsK3
  (func $apUlpsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apUlpsK3" (func $apUlpsK3))

  ;; pure flow: apErrorBudgetK3
  (func $apErrorBudgetK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)) (local.get $p2)) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apErrorBudgetK3" (func $apErrorBudgetK3))

  ;; pure flow: apCancellationK3
  (func $apCancellationK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $q i32)
    (local $r i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1024))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $q (i32.div_s (local.get $p0) (local.get $p2)))
    (local.set $r (i32.rem_s (local.get $p0) (local.get $p2)))
    (if (i32.gt_s (local.get $r) (i32.const 0))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $q))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $q))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "apCancellationK3" (func $apCancellationK3))

  ;; pure flow: apOverflowK3
  (func $apOverflowK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2147483647))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2147483647))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apOverflowK3" (func $apOverflowK3))

  ;; pure flow: apNumericalModelK3
  (func $apNumericalModelK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $apAndK3 (call $apEvidenceK3 (local.get $p1)) (call $apAndK3 (call $apEvidenceK3 (local.get $p2)) (call $apEvidenceK3 (local.get $p3)))))
      )
    )
    (call $apAndK3 (call $apEvidenceK3 (local.get $p1)) (call $apAndK3 (call $apEvidenceK3 (local.get $p2)) (call $apEvidenceK3 (local.get $p3))))
  )
  (export "apNumericalModelK3" (func $apNumericalModelK3))

  ;; pure flow: apInvariantK3
  (func $apInvariantK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apAndK3 (call $apEvidenceK3 (local.get $p0)) (call $apEvidenceK3 (local.get $p1)))
  )
  (export "apInvariantK3" (func $apInvariantK3))

  ;; pure flow: apWitnessK3
  (func $apWitnessK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apAndK3 (call $apEvidenceK3 (local.get $p0)) (call $apEvidenceK3 (local.get $p1)))
  )
  (export "apWitnessK3" (func $apWitnessK3))

  ;; pure flow: apEpochK3
  (func $apEpochK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "apEpochK3" (func $apEpochK3))

  ;; pure flow: apBudgetK3
  (func $apBudgetK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apBudgetK3" (func $apBudgetK3))

  ;; pure flow: apIrK3
  (func $apIrK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apBudgetK3 (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 100000))
  )
  (export "apIrK3" (func $apIrK3))

  ;; pure flow: apLoopK3
  (func $apLoopK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apAndK3 (call $apBudgetK3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1000000)) (call $apEvidenceK3 (local.get $p2)))
  )
  (export "apLoopK3" (func $apLoopK3))

  ;; pure flow: apRegisterK3
  (func $apRegisterK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apBudgetK3 (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 64))
  )
  (export "apRegisterK3" (func $apRegisterK3))

  ;; pure flow: apSpillK3
  (func $apSpillK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apBudgetK3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 10000))
  )
  (export "apSpillK3" (func $apSpillK3))

  ;; pure flow: apInstructionK3
  (func $apInstructionK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apBudgetK3 (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 1000000))
  )
  (export "apInstructionK3" (func $apInstructionK3))

  ;; pure flow: apImportK3
  (func $apImportK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apImportK3" (func $apImportK3))

  ;; pure flow: apPowerOfTwoK3
  (func $apPowerOfTwoK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 64))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 128))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 256))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2048))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8192))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 16384))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 65536))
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
  (export "apPowerOfTwoK3" (func $apPowerOfTwoK3))

  ;; pure flow: apBaseAlignmentK3
  (func $apBaseAlignmentK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $apPowerOfTwoK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p1) (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apBaseAlignmentK3" (func $apBaseAlignmentK3))

  ;; pure flow: apSimdK3
  (func $apSimdK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 64))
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
  (export "apSimdK3" (func $apSimdK3))

  ;; pure flow: apVectorCacheK3
  (func $apVectorCacheK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $apPowerOfTwoK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $apSimdK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p0) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apVectorCacheK3" (func $apVectorCacheK3))

  ;; pure flow: apStrideK3
  (func $apStrideK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $apPowerOfTwoK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p1) (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apStrideK3" (func $apStrideK3))

  ;; pure flow: apBufferK3
  (func $apBufferK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $apPowerOfTwoK3 (local.get $p0)) (i32.const 1))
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
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p2) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p2) (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apBufferK3" (func $apBufferK3))

  ;; pure flow: apBoundsK3
  (func $apBoundsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p4) (i32.const 65536)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p4) (local.get $p0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p2)))
      (then
        (return (i32.const -1))
      )
    )
    (call $apEvidenceK3 (local.get $p5))
  )
  (export "apBoundsK3" (func $apBoundsK3))

  ;; pure flow: apAccessAlignmentK3
  (func $apAccessAlignmentK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $apSimdK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $apEvidenceK3 (local.get $p2))
  )
  (export "apAccessAlignmentK3" (func $apAccessAlignmentK3))

  ;; pure flow: apPagesK3
  (func $apPagesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $remainder i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p1) (i32.const 4096)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $remainder (i32.rem_s (local.get $p0) (i32.const 4096)))
    (if (i32.eq (local.get $remainder) (i32.const 0))
      (then
        (if (i32.gt_s (local.get $p0) (local.get $p1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p0) (call $fungi_checked_sub_i32 (i32.const 4096) (local.get $remainder))) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "apPagesK3" (func $apPagesK3))

  ;; pure flow: apNumericalCombineK3
  (func $apNumericalCombineK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $k0 i32)
    (local $k1 i32)
    (local $k2 i32)
    (local $k3 i32)
    (local $k4 i32)
    (local $k5 i32)
    (local $k6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $k0 (call $apEvidenceK3 (local.get $p0)))
    (local.set $k1 (call $apAndK3 (local.get $k0) (call $apEvidenceK3 (local.get $p1))))
    (local.set $k2 (call $apAndK3 (local.get $k1) (call $apEvidenceK3 (local.get $p2))))
    (local.set $k3 (call $apAndK3 (local.get $k2) (call $apEvidenceK3 (local.get $p3))))
    (local.set $k4 (call $apAndK3 (local.get $k3) (call $apEvidenceK3 (local.get $p4))))
    (local.set $k5 (call $apAndK3 (local.get $k4) (call $apEvidenceK3 (local.get $p5))))
    (local.set $k6 (call $apAndK3 (local.get $k5) (call $apEvidenceK3 (local.get $p6))))
    (local.get $k6)
  )
  (export "apNumericalCombineK3" (func $apNumericalCombineK3))

  ;; pure flow: apNumericalReasons
  (func $apNumericalReasons (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $r0 i32)
    (local $r1 i32)
    (local $r2 i32)
    (local $r3 i32)
    (local $r4 i32)
    (local $r5 i32)
    (local $r6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $r0 (call $apAddReason (i32.const 0) (local.get $p0) (local.get $p7) (i32.const 1)))
    (local.set $r1 (call $apAddReason (local.get $r0) (local.get $p1) (local.get $p7) (i32.const 2)))
    (local.set $r2 (call $apAddReason (local.get $r1) (local.get $p2) (local.get $p7) (i32.const 4)))
    (local.set $r3 (call $apAddReason (local.get $r2) (local.get $p3) (local.get $p7) (i32.const 8)))
    (local.set $r4 (call $apAddReason (local.get $r3) (local.get $p4) (local.get $p7) (i32.const 16)))
    (local.set $r5 (call $apAddReason (local.get $r4) (local.get $p5) (local.get $p7) (i32.const 32)))
    (local.set $r6 (call $apAddReason (local.get $r5) (local.get $p6) (local.get $p7) (i32.const 64)))
    (local.get $r6)
  )
  (export "apNumericalReasons" (func $apNumericalReasons))

  ;; pure flow: apNumericalK3
  (func $apNumericalK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (param $p13 i32) (param $p14 i32) (param $p15 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apNumericalCombineK3 (call $apUlpsK3 (local.get $p0) (local.get $p1) (local.get $p2)) (call $apErrorBudgetK3 (local.get $p0) (local.get $p1) (local.get $p3) (local.get $p4)) (call $apCancellationK3 (local.get $p5) (local.get $p6) (local.get $p7)) (call $apOverflowK3 (local.get $p8) (local.get $p9)) (call $apEvidenceK3 (local.get $p10)) (call $apEvidenceK3 (local.get $p11)) (call $apNumericalModelK3 (local.get $p12) (local.get $p13) (local.get $p14) (local.get $p15)))
  )
  (export "apNumericalK3" (func $apNumericalK3))

  ;; pure flow: apFormalCombineK3
  (func $apFormalCombineK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $k0 i32)
    (local $k1 i32)
    (local $k2 i32)
    (local $k3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $k0 (call $apEvidenceK3 (local.get $p0)))
    (local.set $k1 (call $apAndK3 (local.get $k0) (call $apEvidenceK3 (local.get $p1))))
    (local.set $k2 (call $apAndK3 (local.get $k1) (call $apEvidenceK3 (local.get $p2))))
    (local.set $k3 (call $apAndK3 (local.get $k2) (call $apEvidenceK3 (local.get $p3))))
    (local.get $k3)
  )
  (export "apFormalCombineK3" (func $apFormalCombineK3))

  ;; pure flow: apFormalReasons
  (func $apFormalReasons (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $r0 i32)
    (local $r1 i32)
    (local $r2 i32)
    (local $r3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $r0 (call $apAddReason (i32.const 0) (local.get $p0) (local.get $p4) (i32.const 128)))
    (local.set $r1 (call $apAddReason (local.get $r0) (local.get $p1) (local.get $p4) (i32.const 256)))
    (local.set $r2 (call $apAddReason (local.get $r1) (local.get $p2) (local.get $p4) (i32.const 512)))
    (local.set $r3 (call $apAddReason (local.get $r2) (local.get $p3) (local.get $p4) (i32.const 1024)))
    (local.get $r3)
  )
  (export "apFormalReasons" (func $apFormalReasons))

  ;; pure flow: apFormalK3
  (func $apFormalK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apFormalCombineK3 (call $apEvidenceK3 (local.get $p0)) (call $apInvariantK3 (local.get $p1) (local.get $p2)) (call $apWitnessK3 (local.get $p3) (local.get $p4)) (call $apEpochK3 (local.get $p5) (local.get $p6) (local.get $p7)))
  )
  (export "apFormalK3" (func $apFormalK3))

  ;; pure flow: apCompilerCombineK3
  (func $apCompilerCombineK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $k0 i32)
    (local $k1 i32)
    (local $k2 i32)
    (local $k3 i32)
    (local $k4 i32)
    (local $k5 i32)
    (local $k6 i32)
    (local $k7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $k0 (call $apEvidenceK3 (local.get $p0)))
    (local.set $k1 (call $apAndK3 (local.get $k0) (call $apEvidenceK3 (local.get $p1))))
    (local.set $k2 (call $apAndK3 (local.get $k1) (call $apEvidenceK3 (local.get $p2))))
    (local.set $k3 (call $apAndK3 (local.get $k2) (call $apEvidenceK3 (local.get $p3))))
    (local.set $k4 (call $apAndK3 (local.get $k3) (call $apEvidenceK3 (local.get $p4))))
    (local.set $k5 (call $apAndK3 (local.get $k4) (call $apEvidenceK3 (local.get $p5))))
    (local.set $k6 (call $apAndK3 (local.get $k5) (call $apEvidenceK3 (local.get $p6))))
    (local.set $k7 (call $apAndK3 (local.get $k6) (call $apEvidenceK3 (local.get $p7))))
    (local.get $k7)
  )
  (export "apCompilerCombineK3" (func $apCompilerCombineK3))

  ;; pure flow: apCompilerReasons
  (func $apCompilerReasons (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    (local $r0 i32)
    (local $r1 i32)
    (local $r2 i32)
    (local $r3 i32)
    (local $r4 i32)
    (local $r5 i32)
    (local $r6 i32)
    (local $r7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $r0 (call $apAddReason (i32.const 0) (local.get $p0) (local.get $p8) (i32.const 2048)))
    (local.set $r1 (call $apAddReason (local.get $r0) (local.get $p1) (local.get $p8) (i32.const 4096)))
    (local.set $r2 (call $apAddReason (local.get $r1) (local.get $p2) (local.get $p8) (i32.const 8192)))
    (local.set $r3 (call $apAddReason (local.get $r2) (local.get $p3) (local.get $p8) (i32.const 16384)))
    (local.set $r4 (call $apAddReason (local.get $r3) (local.get $p4) (local.get $p8) (i32.const 32768)))
    (local.set $r5 (call $apAddReason (local.get $r4) (local.get $p5) (local.get $p8) (i32.const 65536)))
    (local.set $r6 (call $apAddReason (local.get $r5) (local.get $p6) (local.get $p8) (i32.const 131072)))
    (local.set $r7 (call $apAddReason (local.get $r6) (local.get $p7) (local.get $p8) (i32.const 262144)))
    (local.get $r7)
  )
  (export "apCompilerReasons" (func $apCompilerReasons))

  ;; pure flow: apCompilerK3
  (func $apCompilerK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (param $p13 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apCompilerCombineK3 (call $apIrK3 (local.get $p0) (local.get $p1)) (call $apLoopK3 (local.get $p2) (local.get $p3) (local.get $p4)) (call $apRegisterK3 (local.get $p5) (local.get $p6)) (call $apSpillK3 (local.get $p7) (local.get $p8)) (call $apInstructionK3 (local.get $p9) (local.get $p10)) (call $apEvidenceK3 (local.get $p11)) (call $apImportK3 (local.get $p12)) (call $apEvidenceK3 (local.get $p13)))
  )
  (export "apCompilerK3" (func $apCompilerK3))

  ;; pure flow: apMemoryCombineK3
  (func $apMemoryCombineK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $k0 i32)
    (local $k1 i32)
    (local $k2 i32)
    (local $k3 i32)
    (local $k4 i32)
    (local $k5 i32)
    (local $k6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $k0 (call $apEvidenceK3 (local.get $p0)))
    (local.set $k1 (call $apAndK3 (local.get $k0) (call $apEvidenceK3 (local.get $p1))))
    (local.set $k2 (call $apAndK3 (local.get $k1) (call $apEvidenceK3 (local.get $p2))))
    (local.set $k3 (call $apAndK3 (local.get $k2) (call $apEvidenceK3 (local.get $p3))))
    (local.set $k4 (call $apAndK3 (local.get $k3) (call $apEvidenceK3 (local.get $p4))))
    (local.set $k5 (call $apAndK3 (local.get $k4) (call $apEvidenceK3 (local.get $p5))))
    (local.set $k6 (call $apAndK3 (local.get $k5) (call $apEvidenceK3 (local.get $p6))))
    (local.get $k6)
  )
  (export "apMemoryCombineK3" (func $apMemoryCombineK3))

  ;; pure flow: apMemoryReasons
  (func $apMemoryReasons (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $r0 i32)
    (local $r1 i32)
    (local $r2 i32)
    (local $r3 i32)
    (local $r4 i32)
    (local $r5 i32)
    (local $r6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $r0 (call $apAddReason (i32.const 0) (local.get $p0) (local.get $p7) (i32.const 524288)))
    (local.set $r1 (call $apAddReason (local.get $r0) (local.get $p1) (local.get $p7) (i32.const 1048576)))
    (local.set $r2 (call $apAddReason (local.get $r1) (local.get $p2) (local.get $p7) (i32.const 2097152)))
    (local.set $r3 (call $apAddReason (local.get $r2) (local.get $p3) (local.get $p7) (i32.const 4194304)))
    (local.set $r4 (call $apAddReason (local.get $r3) (local.get $p4) (local.get $p7) (i32.const 8388608)))
    (local.set $r5 (call $apAddReason (local.get $r4) (local.get $p5) (local.get $p7) (i32.const 16777216)))
    (local.set $r6 (call $apAddReason (local.get $r5) (local.get $p6) (local.get $p7) (i32.const 33554432)))
    (local.get $r6)
  )
  (export "apMemoryReasons" (func $apMemoryReasons))

  ;; pure flow: apMemoryK3
  (func $apMemoryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $apMemoryCombineK3 (call $apBaseAlignmentK3 (local.get $p0) (local.get $p1)) (call $apVectorCacheK3 (local.get $p0) (local.get $p2) (local.get $p3)) (call $apStrideK3 (local.get $p0) (local.get $p4) (local.get $p5)) (call $apBufferK3 (local.get $p0) (local.get $p4) (local.get $p6)) (call $apBoundsK3 (local.get $p1) (local.get $p6) (local.get $p7) (local.get $p8) (local.get $p9) (local.get $p10)) (call $apAccessAlignmentK3 (local.get $p7) (local.get $p2) (local.get $p11)) (call $apPagesK3 (local.get $p6) (local.get $p12)))
  )
  (export "apMemoryK3" (func $apMemoryK3))

  ;; pure flow: apCompositeK3
  (func $apCompositeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $a (call $apAndK3 (call $apEvidenceK3 (local.get $p0)) (call $apEvidenceK3 (local.get $p1))))
    (local.set $b (call $apAndK3 (call $apEvidenceK3 (local.get $p2)) (call $apEvidenceK3 (local.get $p3))))
    (local.set $c (call $apAndK3 (local.get $a) (local.get $b)))
    (call $apAndK3 (local.get $c) (call $apEvidenceK3 (local.get $p4)))
  )
  (export "apCompositeK3" (func $apCompositeK3))

)