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
    (local $totalLen i32)
    (local $idx i32)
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
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8388608))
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
    (local.set $totalLen (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (local.set $idx (call $fungi_checked_add_i32 (local.get $p0) (local.get $p2)))
    (local.set $off (call $fungi_checked_mul_i32 (local.get $idx) (i32.const 2)))
    (local.set $byteLen (call $fungi_checked_mul_i32 (local.get $totalLen) (i32.const 2)))
    (local.set $lo (call $fungi_slice_read_u8 (i32.const 0) (local.get $byteLen) (local.get $off)))
    (local.set $hi (call $fungi_slice_read_u8 (i32.const 0) (local.get $byteLen) (call $fungi_checked_add_i32 (local.get $off) (i32.const 1))))
    (call $fungi_checked_add_i32 (local.get $lo) (call $fungi_checked_mul_i32 (local.get $hi) (i32.const 256)))
  )
  (export "unitAt" (func $unitAt))

  ;; pure flow: toLowerAscii
  (func $toLowerAscii (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 65))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 90))
          (then
            (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 32)))
          )
        )
        (return (local.get $p0))
      )
    )
    (local.get $p0)
  )
  (export "toLowerAscii" (func $toLowerAscii))

  ;; pure flow: addPos
  (func $addPos (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const 8388608))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8388608))
      (then
        (return (i32.const 8388608))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "addPos" (func $addPos))

  ;; pure flow: keepUnless
  (func $keepUnless (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "keepUnless" (func $keepUnless))

  ;; pure flow: stepWhile
  (func $stepWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 8388609))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8388608))
      (then
        (return (i32.const 8388609))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (call $addPos (local.get $p0) (i32.const 1))
  )
  (export "stepWhile" (func $stepWhile))

  ;; pure flow: bitVal
  (func $bitVal (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (i32.const 0)
  )
  (export "bitVal" (func $bitVal))

  ;; pure flow: fungiMinSupportedVersion
  (func $fungiMinSupportedVersion (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 1)
  )
  (export "fungiMinSupportedVersion" (func $fungiMinSupportedVersion))

  ;; pure flow: fungiCurrentVersion
  (func $fungiCurrentVersion (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 1)
  )
  (export "fungiCurrentVersion" (func $fungiCurrentVersion))

  ;; pure flow: maxExprDepth
  (func $maxExprDepth (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 256)
  )
  (export "maxExprDepth" (func $maxExprDepth))

  ;; pure flow: maxRecordFields
  (func $maxRecordFields (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 64)
  )
  (export "maxRecordFields" (func $maxRecordFields))

  ;; pure flow: maxRequirementConstraints
  (func $maxRequirementConstraints (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 64)
  )
  (export "maxRequirementConstraints" (func $maxRequirementConstraints))

  ;; pure flow: parseExprDepthGateK3
  (func $parseExprDepthGateK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "parseExprDepthGateK3" (func $parseExprDepthGateK3))

  ;; pure flow: recordFieldCountGateK3
  (func $recordFieldCountGateK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "recordFieldCountGateK3" (func $recordFieldCountGateK3))

  ;; pure flow: requirementConstraintCountGateK3
  (func $requirementConstraintCountGateK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "requirementConstraintCountGateK3" (func $requirementConstraintCountGateK3))

  ;; pure flow: requirementMinimumGateK3
  (func $requirementMinimumGateK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "requirementMinimumGateK3" (func $requirementMinimumGateK3))

  ;; pure flow: requireArmsExhaustiveGateK3
  (func $requireArmsExhaustiveGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.ne (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "requireArmsExhaustiveGateK3" (func $requireArmsExhaustiveGateK3))

  ;; pure flow: typeRefTokenLengthGateK3
  (func $typeRefTokenLengthGateK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8192))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "typeRefTokenLengthGateK3" (func $typeRefTokenLengthGateK3))

  ;; pure flow: typeRefDepthGateK3
  (func $typeRefDepthGateK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "typeRefDepthGateK3" (func $typeRefDepthGateK3))

  ;; pure flow: isWsUnit
  (func $isWsUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWsUnit" (func $isWsUnit))

  ;; pure flow: isTrimWsUnit
  (func $isTrimWsUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isTrimWsUnit" (func $isTrimWsUnit))

  ;; pure flow: isDigitUnit
  (func $isDigitUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 48))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 57))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "isDigitUnit" (func $isDigitUnit))

  ;; pure flow: decAccumBounded
  (func $decAccumBounded (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1000000000))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 100000000))
      (then
        (return (i32.const 1000000000))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1000000000))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 1000000000))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 10)) (local.get $p1))
  )
  (export "decAccumBounded" (func $decAccumBounded))

  ;; pure flow: skipTrimWsOnLine
  (func $skipTrimWsOnLine (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (i32.const 0) (local.get $p0) (local.get $i)))
        (local.set $ok (call $isTrimWsUnit (local.get $c)))
        (local.set $out (call $keepUnless (local.get $out) (call $addPos (local.get $i) (i32.const 1)) (local.get $ok)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p0) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "skipTrimWsOnLine" (func $skipTrimWsOnLine))

  ;; pure flow: skipSpaceTabOnLine
  (func $skipSpaceTabOnLine (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (i32.const 0) (local.get $p0) (local.get $i)))
        (local.set $ok (call $isWsUnit (local.get $c)))
        (local.set $out (call $keepUnless (local.get $out) (call $addPos (local.get $i) (i32.const 1)) (local.get $ok)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p0) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "skipSpaceTabOnLine" (func $skipSpaceTabOnLine))

  ;; pure flow: skipDigitsOnLine
  (func $skipDigitsOnLine (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (i32.const 0) (local.get $p0) (local.get $i)))
        (local.set $ok (call $isDigitUnit (local.get $c)))
        (local.set $out (call $keepUnless (local.get $out) (call $addPos (local.get $i) (i32.const 1)) (local.get $ok)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p0) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "skipDigitsOnLine" (func $skipDigitsOnLine))

  ;; pure flow: digitValue
  (func $digitValue (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 48))
  )
  (export "digitValue" (func $digitValue))

  ;; pure flow: parseDecimalSlice
  (func $parseDecimalSlice (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $acc i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $d i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $acc (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (i32.const 0) (local.get $p0) (local.get $i)))
        (local.set $d (call $digitValue (local.get $c)))
        (local.set $acc (call $decAccumBounded (local.get $acc) (local.get $d)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p2) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "parseDecimalSlice" (func $parseDecimalSlice))

  ;; pure flow: bomOffset
  (func $bomOffset (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 65279))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "bomOffset" (func $bomOffset))

  ;; pure flow: checkTrailingCommentOrEol
  (func $checkTrailingCommentOrEol (param $p0 i32) (param $p1 i32) (result i32)
    (local $ch i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $ch (call $unitAt (i32.const 0) (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $ch) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $ch) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (call $addPos (local.get $p1) (i32.const 1)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "checkTrailingCommentOrEol" (func $checkTrailingCommentOrEol))

  ;; pure flow: scanVersionHeaderLine
  (func $scanVersionHeaderLine (param $p0 i32) (result i32)
    (local $bom i32)
    (local $pos0 i32)
    (local $pos1 i32)
    (local $pos2 i32)
    (local $pos3 i32)
    (local $pos4 i32)
    (local $val i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8388608))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bom (call $bomOffset (local.get $p0)))
    (local.set $pos0 (call $skipTrimWsOnLine (local.get $p0) (local.get $bom)))
    (if (i32.ge_s (local.get $pos0) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (local.get $pos0)) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addPos (local.get $pos0) (i32.const 8)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (local.get $pos0)) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 1))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 2))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 3))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 4))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 5))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 6))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (call $addPos (local.get $pos0) (i32.const 7))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos1 (call $addPos (local.get $pos0) (i32.const 8)))
    (if (i32.ge_s (local.get $pos1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isWsUnit (call $unitAt (i32.const 0) (local.get $p0) (local.get $pos1))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos2 (call $skipSpaceTabOnLine (local.get $p0) (local.get $pos1)))
    (if (i32.ge_s (local.get $pos2) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDigitUnit (call $unitAt (i32.const 0) (local.get $p0) (local.get $pos2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos3 (call $skipDigitsOnLine (local.get $p0) (local.get $pos2)))
    (local.set $pos4 (call $skipTrimWsOnLine (local.get $p0) (local.get $pos3)))
    (if (i32.eq (call $checkTrailingCommentOrEol (local.get $p0) (local.get $pos4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $val (call $parseDecimalSlice (local.get $p0) (local.get $pos2) (local.get $pos3)))
    (if (i32.eq (local.get $val) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (local.get $val)
  )
  (export "scanVersionHeaderLine" (func $scanVersionHeaderLine))

  ;; pure flow: versionHeaderGateK3
  (func $versionHeaderGateK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "versionHeaderGateK3" (func $versionHeaderGateK3))

  ;; pure flow: infixOperatorPrecedenceUtf16_len1
  (func $infixOperatorPrecedenceUtf16_len1 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.eq (local.get $c0) (i32.const 60))
      (then
        (return (i32.const 40))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 62))
      (then
        (return (i32.const 40))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 43))
      (then
        (return (i32.const 50))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 45))
      (then
        (return (i32.const 50))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 42))
      (then
        (return (i32.const 60))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 47))
      (then
        (return (i32.const 60))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 37))
      (then
        (return (i32.const 60))
      )
    )
    (i32.const 0)
  )
  (export "infixOperatorPrecedenceUtf16_len1" (func $infixOperatorPrecedenceUtf16_len1))

  ;; pure flow: infixOperatorPrecedenceUtf16_len2
  (func $infixOperatorPrecedenceUtf16_len2 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 124)) (then (i32.eq (local.get $c1) (i32.const 124))) (else (i32.const 0)))
      (then
        (return (i32.const 10))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 38)) (then (i32.eq (local.get $c1) (i32.const 38))) (else (i32.const 0)))
      (then
        (return (i32.const 20))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 61)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
      (then
        (return (i32.const 30))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 33)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
      (then
        (return (i32.const 30))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 60)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
      (then
        (return (i32.const 40))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 62)) (then (i32.eq (local.get $c1) (i32.const 61))) (else (i32.const 0)))
      (then
        (return (i32.const 40))
      )
    )
    (i32.const 0)
  )
  (export "infixOperatorPrecedenceUtf16_len2" (func $infixOperatorPrecedenceUtf16_len2))

  ;; pure flow: infixOperatorPrecedenceUtf16
  (func $infixOperatorPrecedenceUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $infixOperatorPrecedenceUtf16_len1 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $infixOperatorPrecedenceUtf16_len2 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "infixOperatorPrecedenceUtf16" (func $infixOperatorPrecedenceUtf16))

  ;; pure flow: infixOperatorAssociativity
  (func $infixOperatorAssociativity (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 10))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 60))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "infixOperatorAssociativity" (func $infixOperatorAssociativity))

  ;; pure flow: nodeFlagsCompute
  (func $nodeFlagsCompute (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $m1 i32)
    (local $m2 i32)
    (local $m3 i32)
    (local $m4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $m1 (call $addPos (call $bitVal (local.get $p0) (i32.const 1)) (call $bitVal (local.get $p1) (i32.const 2))))
    (local.set $m2 (call $addPos (call $bitVal (local.get $p2) (i32.const 4)) (call $bitVal (local.get $p3) (i32.const 8))))
    (local.set $m3 (call $addPos (call $bitVal (local.get $p4) (i32.const 16)) (call $bitVal (local.get $p5) (i32.const 32))))
    (local.set $m4 (call $addPos (call $bitVal (local.get $p6) (i32.const 64)) (call $bitVal (local.get $p7) (i32.const 128))))
    (call $addPos (call $addPos (local.get $m1) (local.get $m2)) (call $addPos (local.get $m3) (local.get $m4)))
  )
  (export "nodeFlagsCompute" (func $nodeFlagsCompute))

  ;; pure flow: builtinGenericIdUtf16_len3
  (func $builtinGenericIdUtf16_len3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 83)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 5))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 77)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 112))) (else (i32.const 0)))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len3" (func $builtinGenericIdUtf16_len3))

  ;; pure flow: builtinGenericIdUtf16_len4
  (func $builtinGenericIdUtf16_len4 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 76)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len4" (func $builtinGenericIdUtf16_len4))

  ;; pure flow: builtinGenericIdUtf16_len5
  (func $builtinGenericIdUtf16_len5 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 65)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 77)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 10))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 66)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 13))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len5" (func $builtinGenericIdUtf16_len5))

  ;; pure flow: builtinGenericIdUtf16_len6
  (func $builtinGenericIdUtf16_len6 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 79)) (then (i32.eq (local.get $c1) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 82)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 86)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0)))
      (then
        (return (i32.const 8))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 77)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 120))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 84)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0)))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 83)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 16))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len6" (func $builtinGenericIdUtf16_len6))

  ;; pure flow: builtinGenericIdUtf16_len7
  (func $builtinGenericIdUtf16_len7 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 67)) (then (i32.eq (local.get $c1) (i32.const 104))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 108))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 90)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 80))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 114))) (else (i32.const 0)))
      (then
        (return (i32.const 17))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len7" (func $builtinGenericIdUtf16_len7))

  ;; pure flow: builtinGenericIdUtf16_len9
  (func $builtinGenericIdUtf16_len9 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 65)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 104))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 14))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 69)) (then (i32.eq (local.get $c1) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 98))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 103))) (else (i32.const 0)))
      (then
        (return (i32.const 15))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len9" (func $builtinGenericIdUtf16_len9))

  ;; pure flow: builtinGenericIdUtf16_len12
  (func $builtinGenericIdUtf16_len12 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    (local $c10 i32)
    (local $c11 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (local.set $c10 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)))
    (local.set $c11 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 82)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 79))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 121))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 86))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 119))) (else (i32.const 0)))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16_len12" (func $builtinGenericIdUtf16_len12))

  ;; pure flow: builtinGenericIdUtf16
  (func $builtinGenericIdUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $builtinGenericIdUtf16_len3 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (call $builtinGenericIdUtf16_len4 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (call $builtinGenericIdUtf16_len5 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (return (call $builtinGenericIdUtf16_len6 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (call $builtinGenericIdUtf16_len7 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (return (call $builtinGenericIdUtf16_len9 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 12))
      (then
        (return (call $builtinGenericIdUtf16_len12 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "builtinGenericIdUtf16" (func $builtinGenericIdUtf16))

  ;; pure flow: builtinGenericArity
  (func $builtinGenericArity (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 2))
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
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 3))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 14))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 15))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 17))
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
  (export "builtinGenericArity" (func $builtinGenericArity))

  ;; pure flow: builtinGenericArgKind
  (func $builtinGenericArgKind (param $p0 i32) (param $p1 i32) (result i32)
    (local $arity i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $arity (call $builtinGenericArity (local.get $p0)))
    (if (if (result i32) (i32.ge_s (local.get $arity) (i32.const 0)) (then (i32.ge_s (local.get $p1) (local.get $arity))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 13)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 14)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 11)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 8)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 9)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 9)) (then (i32.eq (local.get $p1) (i32.const 2))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 10)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 15)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 1)
  )
  (export "builtinGenericArgKind" (func $builtinGenericArgKind))

  ;; pure flow: classifySecureFloorUtf16_len7
  (func $classifySecureFloorUtf16_len7 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 49))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 50))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 51))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 52))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "classifySecureFloorUtf16_len7" (func $classifySecureFloorUtf16_len7))

  ;; pure flow: classifySecureFloorUtf16_len13
  (func $classifySecureFloorUtf16_len13 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    (local $c10 i32)
    (local $c11 i32)
    (local $c12 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (local.set $c10 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)))
    (local.set $c11 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)))
    (local.set $c12 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 12)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 49))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c12) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 50))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c12) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 51))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c12) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 95))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 52))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c12) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "classifySecureFloorUtf16_len13" (func $classifySecureFloorUtf16_len13))

  ;; pure flow: classifySecureFloorUtf16
  (func $classifySecureFloorUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (call $classifySecureFloorUtf16_len7 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 13))
      (then
        (return (call $classifySecureFloorUtf16_len13 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "classifySecureFloorUtf16" (func $classifySecureFloorUtf16))

  ;; pure flow: isDurationSuffixUtf16_len1
  (func $isDurationSuffixUtf16_len1 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))))
    (if (i32.eq (local.get $c0) (i32.const 115))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 109))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 104))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 100))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 119))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 121))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDurationSuffixUtf16_len1" (func $isDurationSuffixUtf16_len1))

  ;; pure flow: isDurationSuffixUtf16_len2
  (func $isDurationSuffixUtf16_len2 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))))
    (local.set $c1 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1))))
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 109)) (then (i32.eq (local.get $c1) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 117)) (then (i32.eq (local.get $c1) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 110)) (then (i32.eq (local.get $c1) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 104)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 119)) (then (i32.eq (local.get $c1) (i32.const 107))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 121)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDurationSuffixUtf16_len2" (func $isDurationSuffixUtf16_len2))

  ;; pure flow: isDurationSuffixUtf16_len3
  (func $isDurationSuffixUtf16_len3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))))
    (local.set $c1 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1))))
    (local.set $c2 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2))))
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 109)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 104)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 100)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 119)) (then (i32.eq (local.get $c1) (i32.const 107))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 121)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDurationSuffixUtf16_len3" (func $isDurationSuffixUtf16_len3))

  ;; pure flow: isDurationSuffixUtf16_len4
  (func $isDurationSuffixUtf16_len4 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))))
    (local.set $c1 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1))))
    (local.set $c2 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2))))
    (local.set $c3 (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3))))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 109)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 100)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 121))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDurationSuffixUtf16_len4" (func $isDurationSuffixUtf16_len4))

  ;; pure flow: isDurationSuffixUtf16
  (func $isDurationSuffixUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $isDurationSuffixUtf16_len1 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $isDurationSuffixUtf16_len2 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $isDurationSuffixUtf16_len3 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (call $isDurationSuffixUtf16_len4 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "isDurationSuffixUtf16" (func $isDurationSuffixUtf16))

  ;; pure flow: classifyHintDirectiveUtf16_len4
  (func $classifyHintDirectiveUtf16_len4 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 100)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "classifyHintDirectiveUtf16_len4" (func $classifyHintDirectiveUtf16_len4))

  ;; pure flow: classifyHintDirectiveUtf16_len5
  (func $classifyHintDirectiveUtf16_len5 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 108)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 110))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "classifyHintDirectiveUtf16_len5" (func $classifyHintDirectiveUtf16_len5))

  ;; pure flow: classifyHintDirectiveUtf16_len6
  (func $classifyHintDirectiveUtf16_len6 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 112)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "classifyHintDirectiveUtf16_len6" (func $classifyHintDirectiveUtf16_len6))

  ;; pure flow: classifyHintDirectiveUtf16_len7
  (func $classifyHintDirectiveUtf16_len7 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "classifyHintDirectiveUtf16_len7" (func $classifyHintDirectiveUtf16_len7))

  ;; pure flow: classifyHintDirectiveUtf16_len8
  (func $classifyHintDirectiveUtf16_len8 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 111)) (then (i32.eq (local.get $c1) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 112)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "classifyHintDirectiveUtf16_len8" (func $classifyHintDirectiveUtf16_len8))

  ;; pure flow: classifyHintDirectiveUtf16
  (func $classifyHintDirectiveUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (call $classifyHintDirectiveUtf16_len4 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (call $classifyHintDirectiveUtf16_len5 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (return (call $classifyHintDirectiveUtf16_len6 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (call $classifyHintDirectiveUtf16_len7 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (return (call $classifyHintDirectiveUtf16_len8 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "classifyHintDirectiveUtf16" (func $classifyHintDirectiveUtf16))

  ;; pure flow: isPostfixValueStateUtf16_len4
  (func $isPostfixValueStateUtf16_len4 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16_len4" (func $isPostfixValueStateUtf16_len4))

  ;; pure flow: isPostfixValueStateUtf16_len6
  (func $isPostfixValueStateUtf16_len6 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 117)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16_len6" (func $isPostfixValueStateUtf16_len6))

  ;; pure flow: isPostfixValueStateUtf16_len7
  (func $isPostfixValueStateUtf16_len7 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 116)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16_len7" (func $isPostfixValueStateUtf16_len7))

  ;; pure flow: isPostfixValueStateUtf16_len8
  (func $isPostfixValueStateUtf16_len8 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16_len8" (func $isPostfixValueStateUtf16_len8))

  ;; pure flow: isPostfixValueStateUtf16_len9
  (func $isPostfixValueStateUtf16_len9 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 112)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 118)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16_len9" (func $isPostfixValueStateUtf16_len9))

  ;; pure flow: isPostfixValueStateUtf16_len11
  (func $isPostfixValueStateUtf16_len11 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    (local $c10 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (local.set $c10 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 117)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16_len11" (func $isPostfixValueStateUtf16_len11))

  ;; pure flow: isPostfixValueStateUtf16
  (func $isPostfixValueStateUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (call $isPostfixValueStateUtf16_len4 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (return (call $isPostfixValueStateUtf16_len6 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (call $isPostfixValueStateUtf16_len7 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (return (call $isPostfixValueStateUtf16_len8 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (return (call $isPostfixValueStateUtf16_len9 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 11))
      (then
        (return (call $isPostfixValueStateUtf16_len11 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "isPostfixValueStateUtf16" (func $isPostfixValueStateUtf16))

  ;; pure flow: isContractSectionUtf16_len2
  (func $isContractSectionUtf16_len2 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 97)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len2" (func $isContractSectionUtf16_len2))

  ;; pure flow: isContractSectionUtf16_len3
  (func $isContractSectionUtf16_len3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 117)) (then (i32.eq (local.get $c1) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len3" (func $isContractSectionUtf16_len3))

  ;; pure flow: isContractSectionUtf16_len5
  (func $isContractSectionUtf16_len5 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 109)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 108))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 97)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 116)) (then (i32.eq (local.get $c1) (i32.const 121))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 118)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len5" (func $isContractSectionUtf16_len5))

  ;; pure flow: isContractSectionUtf16_len6
  (func $isContractSectionUtf16_len6 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 105)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 108)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 101)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 101)) (then (i32.eq (local.get $c1) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 109)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len6" (func $isContractSectionUtf16_len6))

  ;; pure flow: isContractSectionUtf16_len7
  (func $isContractSectionUtf16_len7 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 101)) (then (i32.eq (local.get $c1) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 113))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 99)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 120))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 112)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 116)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 103))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 108)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 103))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len7" (func $isContractSectionUtf16_len7))

  ;; pure flow: isContractSectionUtf16_len8
  (func $isContractSectionUtf16_len8 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 116)) (then (i32.eq (local.get $c1) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 104)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len8" (func $isContractSectionUtf16_len8))

  ;; pure flow: isContractSectionUtf16_len9
  (func $isContractSectionUtf16_len9 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 101)) (then (i32.eq (local.get $c1) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len9" (func $isContractSectionUtf16_len9))

  ;; pure flow: isContractSectionUtf16_len10
  (func $isContractSectionUtf16_len10 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 103)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len10" (func $isContractSectionUtf16_len10))

  ;; pure flow: isContractSectionUtf16_len12
  (func $isContractSectionUtf16_len12 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    (local $c10 i32)
    (local $c11 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (local.set $c10 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)))
    (local.set $c11 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 97)) (then (i32.eq (local.get $c1) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 104))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len12" (func $isContractSectionUtf16_len12))

  ;; pure flow: isContractSectionUtf16_len13
  (func $isContractSectionUtf16_len13 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    (local $c10 i32)
    (local $c11 i32)
    (local $c12 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (local.set $c10 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)))
    (local.set $c11 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)))
    (local.set $c12 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 12)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 111)) (then (i32.eq (local.get $c1) (i32.const 98))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 98))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c10) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c11) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c12) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16_len13" (func $isContractSectionUtf16_len13))

  ;; pure flow: isContractSectionUtf16
  (func $isContractSectionUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $isContractSectionUtf16_len2 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $isContractSectionUtf16_len3 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (call $isContractSectionUtf16_len5 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (return (call $isContractSectionUtf16_len6 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (call $isContractSectionUtf16_len7 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (return (call $isContractSectionUtf16_len8 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (return (call $isContractSectionUtf16_len9 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (return (call $isContractSectionUtf16_len10 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 12))
      (then
        (return (call $isContractSectionUtf16_len12 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 13))
      (then
        (return (call $isContractSectionUtf16_len13 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "isContractSectionUtf16" (func $isContractSectionUtf16))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len2
  (func $classifyTopLevelBoundaryUtf16_len2 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (if (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len2" (func $classifyTopLevelBoundaryUtf16_len2))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len3
  (func $classifyTopLevelBoundaryUtf16_len3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 97)) (then (i32.eq (local.get $c1) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 105))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 108)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 109)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len3" (func $classifyTopLevelBoundaryUtf16_len3))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len4
  (func $classifyTopLevelBoundaryUtf16_len4 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 119))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 112)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 116)) (then (i32.eq (local.get $c1) (i32.const 121))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 101)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 109))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len4" (func $classifyTopLevelBoundaryUtf16_len4))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len5
  (func $classifyTopLevelBoundaryUtf16_len5 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 101)) (then (i32.eq (local.get $c1) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len5" (func $classifyTopLevelBoundaryUtf16_len5))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len6
  (func $classifyTopLevelBoundaryUtf16_len6 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 115)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 105)) (then (i32.eq (local.get $c1) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 105)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 112)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 117)) (then (i32.eq (local.get $c1) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len6" (func $classifyTopLevelBoundaryUtf16_len6))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len7
  (func $classifyTopLevelBoundaryUtf16_len7 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 103)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 99)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 109))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len7" (func $classifyTopLevelBoundaryUtf16_len7))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len8
  (func $classifyTopLevelBoundaryUtf16_len8 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 99)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 103)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 114)) (then (i32.eq (local.get $c1) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 100))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len8" (func $classifyTopLevelBoundaryUtf16_len8))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len9
  (func $classifyTopLevelBoundaryUtf16_len9 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 97)) (then (i32.eq (local.get $c1) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 104))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len9" (func $classifyTopLevelBoundaryUtf16_len9))

  ;; pure flow: classifyTopLevelBoundaryUtf16_len10
  (func $classifyTopLevelBoundaryUtf16_len10 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    (local $c3 i32)
    (local $c4 i32)
    (local $c5 i32)
    (local $c6 i32)
    (local $c7 i32)
    (local $c8 i32)
    (local $c9 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
    (local.set $c3 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)))
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (local.set $c5 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)))
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (local.set $c8 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)))
    (local.set $c9 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 103)) (then (i32.eq (local.get $c1) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $c3) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $c4) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (local.get $c5) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c6) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $c7) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (local.get $c8) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (local.get $c9) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16_len10" (func $classifyTopLevelBoundaryUtf16_len10))

  ;; pure flow: classifyTopLevelBoundaryUtf16
  (func $classifyTopLevelBoundaryUtf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len2 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len3 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len4 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len5 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len6 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len7 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len8 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len9 (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 10))
      (then
        (return (call $classifyTopLevelBoundaryUtf16_len10 (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "classifyTopLevelBoundaryUtf16" (func $classifyTopLevelBoundaryUtf16))

)