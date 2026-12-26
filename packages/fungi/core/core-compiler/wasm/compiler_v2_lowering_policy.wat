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

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: isK3Token
  (func $isK3Token (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isK3Token" (func $isK3Token))

  ;; pure flow: k3And
  (func $k3And (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Token (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
  (export "k3And" (func $k3And))

  ;; pure flow: k3Or
  (func $k3Or (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Token (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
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
    (i32.const -1)
  )
  (export "k3Or" (func $k3Or))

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
    (if (i32.gt_s (local.get $p1) (i32.const 128))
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

  ;; pure flow: isDigitCode
  (func $isDigitCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDigitCode" (func $isDigitCode))

  ;; pure flow: isIdentCharCode
  (func $isIdentCharCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitCode (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isIdentCharCode" (func $isIdentCharCode))

  ;; pure flow: stickyFlagFail
  (func $stickyFlagFail (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "stickyFlagFail" (func $stickyFlagFail))

  ;; pure flow: legacyDigitStartIdx
  (func $legacyDigitStartIdx (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 112))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 36)) (then (i32.ge_s (local.get $p2) (i32.const 3))) (else (i32.const 0))) (then (i32.eq (local.get $p1) (i32.const 112))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "legacyDigitStartIdx" (func $legacyDigitStartIdx))

  ;; pure flow: stickyByteDiff
  (func $stickyByteDiff (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "stickyByteDiff" (func $stickyByteDiff))

  ;; pure flow: refinedIntervalValidK3
  (func $refinedIntervalValidK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "refinedIntervalValidK3" (func $refinedIntervalValidK3))

  ;; pure flow: narrowRelBoundVerdictK3
  (func $narrowRelBoundVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.le_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.lt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.lt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p4) (local.get $p1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p1) (local.get $p2)) (then (i32.eq (local.get $p3) (local.get $p4))) (else (i32.const 0))) (then (i32.eq (local.get $p1) (local.get $p3))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "narrowRelBoundVerdictK3" (func $narrowRelBoundVerdictK3))

  ;; pure flow: narrowCompoundGateK3
  (func $narrowCompoundGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p3) (i32.const 0))
          (then
            (return (call $k3And (local.get $p1) (local.get $p2)))
          )
        )
        (return (call $k3Or (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p3) (i32.const 0))
          (then
            (return (call $k3Or (local.get $p1) (local.get $p2)))
          )
        )
        (return (call $k3And (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const 0)
  )
  (export "narrowCompoundGateK3" (func $narrowCompoundGateK3))

  ;; pure flow: loopAccumulatorGateK3
  (func $loopAccumulatorGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p2) (i32.const 1)) (then (i32.eq (local.get $p3) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "loopAccumulatorGateK3" (func $loopAccumulatorGateK3))

  ;; pure flow: solverClaimAloneK3
  (func $solverClaimAloneK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "solverClaimAloneK3" (func $solverClaimAloneK3))

  ;; pure flow: certificateElideGateK3
  (func $certificateElideGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Token (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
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
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "certificateElideGateK3" (func $certificateElideGateK3))

  ;; pure flow: isLegacySyntheticParamName
  (func $isLegacySyntheticParamName (param $p0 i32) (param $p1 i32) (result i32)
    (local $firstCh i32)
    (local $secondCh i32)
    (local $startIdx i32)
    (local $scanIdx i32)
    (local $badChar i32)
    (local $__while_fuel_0 i32)
    (local $curCh i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $firstCh (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $secondCh (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $startIdx (call $legacyDigitStartIdx (local.get $firstCh) (local.get $secondCh) (local.get $p1)))
    (if (i32.lt_s (local.get $startIdx) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $scanIdx (local.get $startIdx))
    (local.set $badChar (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $scanIdx) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $curCh (call $unitAt (local.get $p0) (local.get $p1) (local.get $scanIdx)))
        (local.set $badChar (call $stickyFlagFail (local.get $badChar) (call $isDigitCode (local.get $curCh))))
        (local.set $scanIdx (call $fungi_checked_add_i32 (local.get $scanIdx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $badChar) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLegacySyntheticParamName" (func $isLegacySyntheticParamName))

  ;; pure flow: isHygienicUserLocalName
  (func $isHygienicUserLocalName (param $p0 i32) (param $p1 i32) (result i32)
    (local $scanIdx i32)
    (local $badChar i32)
    (local $__while_fuel_0 i32)
    (local $curCh i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 36))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $scanIdx (i32.const 3))
    (local.set $badChar (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $scanIdx) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $curCh (call $unitAt (local.get $p0) (local.get $p1) (local.get $scanIdx)))
        (local.set $badChar (call $stickyFlagFail (local.get $badChar) (call $isIdentCharCode (local.get $curCh))))
        (local.set $scanIdx (call $fungi_checked_add_i32 (local.get $scanIdx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $badChar) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isHygienicUserLocalName" (func $isHygienicUserLocalName))

  ;; pure flow: isHygienicParamName
  (func $isHygienicParamName (param $p0 i32) (param $p1 i32) (result i32)
    (local $scanIdx i32)
    (local $badChar i32)
    (local $__while_fuel_0 i32)
    (local $curCh i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 36))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $scanIdx (i32.const 7))
    (local.set $badChar (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $scanIdx) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $curCh (call $unitAt (local.get $p0) (local.get $p1) (local.get $scanIdx)))
        (local.set $badChar (call $stickyFlagFail (local.get $badChar) (call $isIdentCharCode (local.get $curCh))))
        (local.set $scanIdx (call $fungi_checked_add_i32 (local.get $scanIdx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $badChar) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isHygienicParamName" (func $isHygienicParamName))

  ;; pure flow: hygienicSlotCollisionGateK3
  (func $hygienicSlotCollisionGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "hygienicSlotCollisionGateK3" (func $hygienicSlotCollisionGateK3))

  ;; pure flow: bitops32OpcodeByte
  (func $bitops32OpcodeByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 113))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 115))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 118))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 119))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 120))
      )
    )
    (i32.const -1)
  )
  (export "bitops32OpcodeByte" (func $bitops32OpcodeByte))

  ;; pure flow: bitops32IsShiftOrRotate
  (func $bitops32IsShiftOrRotate (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "bitops32IsShiftOrRotate" (func $bitops32IsShiftOrRotate))

  ;; pure flow: bitops32ShiftCountGateK3
  (func $bitops32ShiftCountGateK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 0)) (then (i32.le_s (local.get $p0) (i32.const 31))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bitops32ShiftCountGateK3" (func $bitops32ShiftCountGateK3))

  ;; pure flow: bitops32SecretTaintGateK3
  (func $bitops32SecretTaintGateK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Token (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bitops32SecretTaintGateK3" (func $bitops32SecretTaintGateK3))

  ;; pure flow: bitops32LoweringGateK3
  (func $bitops32LoweringGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $taintV i32)
    (local $shiftV i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (call $bitops32OpcodeByte (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $taintV (call $bitops32SecretTaintGateK3 (local.get $p3) (local.get $p4)))
    (if (i32.eq (call $bitops32IsShiftOrRotate (local.get $p0)) (i32.const 0))
      (then
        (return (local.get $taintV))
      )
    )
    (local.set $shiftV (call $bitops32ShiftCountGateK3 (local.get $p1) (local.get $p2)))
    (call $k3And (local.get $taintV) (local.get $shiftV))
  )
  (export "bitops32LoweringGateK3" (func $bitops32LoweringGateK3))

  ;; pure flow: sliceEqualsContractGateK3
  (func $sliceEqualsContractGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $trustV i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $trustV (call $k3And (local.get $p3) (local.get $p4)))
    (if (i32.ne (local.get $trustV) (i32.const 1))
      (then
        (return (local.get $trustV))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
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
  (export "sliceEqualsContractGateK3" (func $sliceEqualsContractGateK3))

  ;; pure flow: sliceEqualsBytesK3
  (func $sliceEqualsBytesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $idx i32)
    (local $diffFlag i32)
    (local $__while_fuel_0 i32)
    (local $byteA i32)
    (local $byteB i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $idx (i32.const 0))
    (local.set $diffFlag (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $idx) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $byteA (call $fungi_slice_read_u8 (i32.const 0) (local.get $p0) (local.get $idx)))
        (local.set $byteB (call $fungi_slice_read_u8 (local.get $p0) (local.get $p0) (local.get $idx)))
        (local.set $diffFlag (call $stickyByteDiff (local.get $diffFlag) (local.get $byteA) (local.get $byteB)))
        (local.set $idx (call $fungi_checked_add_i32 (local.get $idx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $diffFlag) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "sliceEqualsBytesK3" (func $sliceEqualsBytesK3))

  ;; pure flow: structuredArmExitValidK3
  (func $structuredArmExitValidK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "structuredArmExitValidK3" (func $structuredArmExitValidK3))

  ;; pure flow: structuredLoopContinueGateK3
  (func $structuredLoopContinueGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $thenV i32)
    (local $elseV i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p6)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p7)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p7) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $thenV (call $structuredArmExitValidK3 (local.get $p2) (local.get $p0)))
    (local.set $elseV (call $structuredArmExitValidK3 (local.get $p3) (local.get $p0)))
    (call $k3And (local.get $thenV) (local.get $elseV))
  )
  (export "structuredLoopContinueGateK3" (func $structuredLoopContinueGateK3))

)