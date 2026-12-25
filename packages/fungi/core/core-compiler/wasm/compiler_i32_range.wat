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

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_slice_read_u8 (param $base i32) (param $len i32) (param $index i32) (result i32)
    ;; Fail-closed bounded u8 read from exported linear memory (exact i64 range check)
    (if (i32.lt_s (local.get $base) (i32.const 0)) (then unreachable))
    (if (i32.lt_s (local.get $len) (i32.const 0)) (then unreachable))
    (if (i32.lt_s (local.get $index) (i32.const 0)) (then unreachable))
    (if (i32.ge_s (local.get $index) (local.get $len)) (then unreachable))
    (if (i64.gt_u
      (i64.add (i64.extend_i32_u (local.get $base)) (i64.extend_i32_u (local.get $len)))
      (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16)))
      (then unreachable))
    (i32.load8_u (i32.add (local.get $base) (local.get $index))))

  ;; pure flow: unitAt
  (func $unitAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $off i32)
    (local $byteLen i32)
    (local $lo i32)
    (local $hi i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $off (call $fungi_checked_mul_i32 (local.get $p2) (i32.const 2)))
    (local.set $byteLen (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 2)))
    (local.set $lo (call $fungi_slice_read_u8 (local.get $p0) (local.get $byteLen) (local.get $off)))
    (local.set $hi (call $fungi_slice_read_u8 (local.get $p0) (local.get $byteLen) (call $fungi_checked_add_i32 (local.get $off) (i32.const 1))))
    (call $fungi_checked_add_i32 (local.get $lo) (call $fungi_checked_mul_i32 (local.get $hi) (i32.const 256)))
  )
  (export "unitAt" (func $unitAt))

  ;; pure flow: i32MinValue
  (func $i32MinValue (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1))
  )
  (export "i32MinValue" (func $i32MinValue))

  ;; pure flow: i32MaxValue
  (func $i32MaxValue (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 2147483647)
  )
  (export "i32MaxValue" (func $i32MaxValue))

  ;; pure flow: i32AddVerdictK3
  (func $i32AddVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $hiLim i32)
    (local $loLim i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $hiLim (call $fungi_checked_sub_i32 (i32.const 2147483647) (local.get $p1)))
        (if (i32.gt_s (local.get $p0) (local.get $hiLim))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (local.set $loLim (call $fungi_checked_sub_i32 (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)) (local.get $p1)))
    (if (i32.lt_s (local.get $p0) (local.get $loLim))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32AddVerdictK3" (func $i32AddVerdictK3))

  ;; pure flow: i32SubVerdictK3
  (func $i32SubVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $hiLim i32)
    (local $loLim i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (local.set $hiLim (call $fungi_checked_add_i32 (i32.const 2147483647) (local.get $p1)))
        (if (i32.gt_s (local.get $p0) (local.get $hiLim))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (local.set $loLim (call $fungi_checked_add_i32 (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)) (local.get $p1)))
    (if (i32.lt_s (local.get $p0) (local.get $loLim))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32SubVerdictK3" (func $i32SubVerdictK3))

  ;; pure flow: i32MulPosPosK3
  (func $i32MulPosPosK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $lim i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lim (i32.div_s (i32.const 2147483647) (local.get $p1)))
    (if (i32.gt_s (local.get $p0) (local.get $lim))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32MulPosPosK3" (func $i32MulPosPosK3))

  ;; pure flow: i32MulPosNegK3
  (func $i32MulPosNegK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $lim i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lim (i32.div_s (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)) (local.get $p0)))
    (if (i32.lt_s (local.get $p1) (local.get $lim))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32MulPosNegK3" (func $i32MulPosNegK3))

  ;; pure flow: i32MulNegPosK3
  (func $i32MulNegPosK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $lim i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lim (i32.div_s (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)) (local.get $p1)))
    (if (i32.lt_s (local.get $p0) (local.get $lim))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32MulNegPosK3" (func $i32MulNegPosK3))

  ;; pure flow: i32MulNegNegK3
  (func $i32MulNegNegK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $lim i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (i32.const -2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const -2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lim (i32.div_s (i32.const 2147483647) (local.get $p1)))
    (if (i32.lt_s (local.get $p0) (local.get $lim))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32MulNegNegK3" (func $i32MulNegNegK3))

  ;; pure flow: i32MulVerdictK3
  (func $i32MulVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $minVal i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $minVal (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const -1)) (then (i32.eq (local.get $p1) (local.get $minVal))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const -1)) (then (i32.eq (local.get $p0) (local.get $minVal))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p0) (i32.const 0)) (then (i32.gt_s (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (call $i32MulPosPosK3 (local.get $p0) (local.get $p1)))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p0) (i32.const 0)) (then (i32.lt_s (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (call $i32MulPosNegK3 (local.get $p0) (local.get $p1)))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.gt_s (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (call $i32MulNegPosK3 (local.get $p0) (local.get $p1)))
      )
    )
    (call $i32MulNegNegK3 (local.get $p0) (local.get $p1))
  )
  (export "i32MulVerdictK3" (func $i32MulVerdictK3))

  ;; pure flow: i32DivTrapKind
  (func $i32DivTrapKind (param $p0 i32) (param $p1 i32) (result i32)
    (local $minVal i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (local.set $minVal (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)))
    (if (if (result i32) (i32.eq (local.get $p0) (local.get $minVal)) (then (i32.eq (local.get $p1) (i32.const -1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "i32DivTrapKind" (func $i32DivTrapKind))

  ;; pure flow: i32DivVerdictK3
  (func $i32DivVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $i32DivTrapKind (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "i32DivVerdictK3" (func $i32DivVerdictK3))

  ;; pure flow: i32ModTrapKind
  (func $i32ModTrapKind (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "i32ModTrapKind" (func $i32ModTrapKind))

  ;; pure flow: i32ModVerdictK3
  (func $i32ModVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "i32ModVerdictK3" (func $i32ModVerdictK3))

  ;; pure flow: i32NegVerdictK3
  (func $i32NegVerdictK3 (param $p0 i32) (result i32)
    (local $minVal i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $minVal (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)))
    (if (i32.eq (local.get $p0) (local.get $minVal))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32NegVerdictK3" (func $i32NegVerdictK3))

  ;; pure flow: i32AbsVerdictK3
  (func $i32AbsVerdictK3 (param $p0 i32) (result i32)
    (local $minVal i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $minVal (call $fungi_checked_sub_i32 (i32.const -2147483647) (i32.const 1)))
    (if (i32.eq (local.get $p0) (local.get $minVal))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "i32AbsVerdictK3" (func $i32AbsVerdictK3))

  ;; pure flow: intervalClassifyBoundaryK3
  (func $intervalClassifyBoundaryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "intervalClassifyBoundaryK3" (func $intervalClassifyBoundaryK3))

  ;; pure flow: intervalDivOverflowK3
  (func $intervalDivOverflowK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p2) (i32.const 1)) (then (i32.eq (local.get $p5) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "intervalDivOverflowK3" (func $intervalDivOverflowK3))

  ;; pure flow: overflowSeverityCode
  (func $overflowSeverityCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "overflowSeverityCode" (func $overflowSeverityCode))

  ;; pure flow: analysisCoverageK3
  (func $analysisCoverageK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "analysisCoverageK3" (func $analysisCoverageK3))

  ;; pure flow: repairProposalRequiresOwnerApproval
  (func $repairProposalRequiresOwnerApproval (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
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
  (export "repairProposalRequiresOwnerApproval" (func $repairProposalRequiresOwnerApproval))

  ;; pure flow: flipComparisonOp
  (func $flipComparisonOp (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 3))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 6))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 5))
      )
      (else
    (return (i32.const 0))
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
  (export "flipComparisonOp" (func $flipComparisonOp))

  ;; pure flow: swapComparisonOp
  (func $swapComparisonOp (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 3))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 5))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 6))
      )
      (else
    (return (i32.const 0))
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
  (export "swapComparisonOp" (func $swapComparisonOp))

  ;; pure flow: isInt32TypeName
  (func $isInt32TypeName (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ne (local.get $p1) (i32.const 3)) (then (i32.ne (local.get $p1) (i32.const 5))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 51))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 50))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isInt32TypeName" (func $isInt32TypeName))

  ;; pure flow: fixEditSpanValidK3
  (func $fixEditSpanValidK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $maxEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1000000000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $maxEnd (call $fungi_checked_add_i32 (local.get $p4) (i32.const 1)))
    (if (i32.gt_s (local.get $p2) (local.get $maxEnd))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "fixEditSpanValidK3" (func $fixEditSpanValidK3))

  ;; pure flow: fixEditsOverlapK3
  (func $fixEditsOverlapK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p1) (local.get $p5)) (then (i32.lt_s (local.get $p4) (local.get $p2))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "fixEditsOverlapK3" (func $fixEditsOverlapK3))

  ;; pure flow: autoFixAcceptCountK3
  (func $autoFixAcceptCountK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $p1) (i32.const 0)) (then (i32.lt_s (local.get $p2) (local.get $p1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 0)) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "autoFixAcceptCountK3" (func $autoFixAcceptCountK3))

)