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
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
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

  ;; pure flow: isValidRange
  (func $isValidRange (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isValidRange" (func $isValidRange))

  ;; pure flow: notBit
  (func $notBit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "notBit" (func $notBit))

  ;; pure flow: eqBit
  (func $eqBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqBit" (func $eqBit))

  ;; pure flow: geBit
  (func $geBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "geBit" (func $geBit))

  ;; pure flow: ltBit
  (func $ltBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "ltBit" (func $ltBit))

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

  ;; pure flow: minInt
  (func $minInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "minInt" (func $minInt))

  ;; pure flow: addIdx
  (func $addIdx (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "addIdx" (func $addIdx))

  ;; pure flow: subIdx
  (func $subIdx (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1))
  )
  (export "subIdx" (func $subIdx))

  ;; pure flow: winLimit
  (func $winLimit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (local.get $p1))
      )
    )
    (call $minInt (local.get $p1) (call $fungi_checked_add_i32 (local.get $p0) (i32.const 65536)))
  )
  (export "winLimit" (func $winLimit))

  ;; pure flow: addDecDigit
  (func $addDecDigit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 99999999))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 57))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 10)) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 48)))
  )
  (export "addDecDigit" (func $addDecDigit))

  ;; pure flow: nextSearchIdx
  (func $nextSearchIdx (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "nextSearchIdx" (func $nextSearchIdx))

  ;; pure flow: stepWhile
  (func $stepWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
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
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "stepWhile" (func $stepWhile))

  ;; pure flow: nextWindowPos
  (func $nextWindowPos (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (local.get $p1))
      )
    )
    (call $minInt (call $fungi_checked_add_i32 (local.get $p0) (i32.const 65536)) (local.get $p1))
  )
  (export "nextWindowPos" (func $nextWindowPos))

  ;; pure flow: isDigitCu
  (func $isDigitCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDigitCu" (func $isDigitCu))

  ;; pure flow: isUpperCu
  (func $isUpperCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isUpperCu" (func $isUpperCu))

  ;; pure flow: isLowerCu
  (func $isLowerCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerCu" (func $isLowerCu))

  ;; pure flow: isAlphaCu
  (func $isAlphaCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isUpperCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isLowerCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAlphaCu" (func $isAlphaCu))

  ;; pure flow: isAlnumCu
  (func $isAlnumCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlphaCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAlnumCu" (func $isAlnumCu))

  ;; pure flow: isWordCu
  (func $isWordCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWordCu" (func $isWordCu))

  ;; pure flow: isHexCu
  (func $isHexCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 70))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 102))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isHexCu" (func $isHexCu))

  ;; pure flow: isLowerHexCu
  (func $isLowerHexCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 102))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerHexCu" (func $isLowerHexCu))

  ;; pure flow: isAlphaUnderCu
  (func $isAlphaUnderCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlphaCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAlphaUnderCu" (func $isAlphaUnderCu))

  ;; pure flow: isSemverNumEnd
  (func $isSemverNumEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $c0 i32)
    (local $limit i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $cont i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $c0) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $c0) (i32.const 57))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 48))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
      )
    )
    (local.set $limit (call $minInt (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))))
    (local.set $pos (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (local.set $out (local.get $limit))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $limit)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cont (call $isDigitCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $out (call $keepUnless (local.get $out) (local.get $pos) (call $notBit (local.get $cont))))
        (local.set $pos (call $stepWhile (local.get $pos) (local.get $limit) (local.get $cont)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "isSemverNumEnd" (func $isSemverNumEnd))

  ;; pure flow: isSemverPreCu
  (func $isSemverPreCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSemverPreCu" (func $isSemverPreCu))

  ;; pure flow: isSemverK3
  (func $isSemverK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $e1 i32)
    (local $e2 i32)
    (local $e3 i32)
    (local $preStart i32)
    (local $preLen i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 94))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e1 (call $isSemverNumEnd (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.lt_s (local.get $e1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e1)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e2 (call $isSemverNumEnd (local.get $p0) (local.get $p1) (call $addIdx (local.get $e1) (i32.const 1))))
    (if (i32.lt_s (local.get $e2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e2)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e3 (call $isSemverNumEnd (local.get $p0) (local.get $p1) (call $addIdx (local.get $e2) (i32.const 1))))
    (if (i32.lt_s (local.get $e3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $e3) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e3)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $preStart (call $addIdx (local.get $e3) (i32.const 1)))
    (if (i32.lt_s (local.get $preStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $preLen (call $subIdx (local.get $p1) (local.get $preStart)))
    (if (i32.lt_s (local.get $preLen) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $preLen) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $preStart))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isSemverPreCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSemverK3" (func $isSemverK3))

  ;; pure flow: semverMajor
  (func $semverMajor (param $p0 i32) (param $p1 i32) (result i32)
    (local $e1 i32)
    (local $acc i32)
    (local $pos i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $isSemverK3 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e1 (call $isSemverNumEnd (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.lt_s (local.get $e1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $e1) (i32.const 9))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $acc (i32.const 0))
    (local.set $pos (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $e1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $acc (call $addDecDigit (local.get $acc) (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $pos (call $fungi_checked_add_i32 (local.get $pos) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $acc)
  )
  (export "semverMajor" (func $semverMajor))

  ;; pure flow: isOutDirCu
  (func $isOutDirCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 126))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 61))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 43))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isOutDirCu" (func $isOutDirCu))

  ;; pure flow: isDotSegment
  (func $isDotSegment (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $slen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $slen (call $subIdx (local.get $p3) (local.get $p2)))
    (if (if (result i32) (i32.eq (local.get $slen) (i32.const 1)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $slen) (i32.const 2)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 46))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (call $addIdx (local.get $p2) (i32.const 1))) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDotSegment" (func $isDotSegment))

  ;; pure flow: scanSlashEnd
  (func $scanSlashEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $bad i32)
    (local $isSlash i32)
    (local $stop i32)
    (local $cand i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $bad (call $notBit (call $isOutDirCu (local.get $c))))
        (local.set $isSlash (call $eqBit (local.get $c) (i32.const 47)))
        (local.set $stop (call $keepUnless (local.get $isSlash) (i32.const 1) (local.get $bad)))
        (local.set $cand (call $keepUnless (local.get $pos) (i32.const -1) (local.get $bad)))
        (local.set $out (call $keepUnless (local.get $out) (local.get $cand) (local.get $stop)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (local.get $stop)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanSlashEnd" (func $scanSlashEnd))

  ;; pure flow: isOutDirTokenK3
  (func $isOutDirTokenK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $segEnd i32)
    (local $badChar i32)
    (local $badDot i32)
    (local $bad i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $segEnd (call $scanSlashEnd (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $badChar (call $ltBit (local.get $segEnd) (i32.const 0)))
        (local.set $badDot (call $isDotSegment (local.get $p0) (local.get $p1) (local.get $pos) (local.get $segEnd)))
        (local.set $bad (call $keepUnless (local.get $badDot) (i32.const 1) (local.get $badChar)))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (local.get $bad)))
        (local.set $pos (call $keepUnless (call $addIdx (local.get $segEnd) (i32.const 1)) (local.get $p1) (local.get $bad)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isOutDirTokenK3" (func $isOutDirTokenK3))

  ;; pure flow: isSummaryIdCu
  (func $isSummaryIdCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSummaryIdCu" (func $isSummaryIdCu))

  ;; pure flow: isSummaryIdK3
  (func $isSummaryIdK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isSummaryIdCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSummaryIdK3" (func $isSummaryIdK3))

  ;; pure flow: scanDigitsWindow
  (func $scanDigitsWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $cont i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p3))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cont (call $isDigitCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $out (call $keepUnless (local.get $out) (local.get $pos) (call $notBit (local.get $cont))))
        (local.set $pos (call $stepWhile (local.get $pos) (local.get $p3) (local.get $cont)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanDigitsWindow" (func $scanDigitsWindow))

  ;; pure flow: scanDigitsAll
  (func $scanDigitsAll (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $nextPos i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $nextPos (call $scanDigitsWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $stopped (call $ltBit (local.get $nextPos) (local.get $limit)))
        (local.set $out (call $keepUnless (local.get $out) (local.get $nextPos) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $out) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $out)
  )
  (export "scanDigitsAll" (func $scanDigitsAll))

  ;; pure flow: checkPreCharsWindow
  (func $checkPreCharsWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isSemverPreCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p3) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "checkPreCharsWindow" (func $checkPreCharsWindow))

  ;; pure flow: isSummaryVersionK3
  (func $isSummaryVersionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $e1 i32)
    (local $e2 i32)
    (local $e3 i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e1 (call $scanDigitsAll (local.get $p0) (local.get $p1) (i32.const 0)))
    (if (i32.lt_s (local.get $e1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e1)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e2 (call $scanDigitsAll (local.get $p0) (local.get $p1) (call $addIdx (local.get $e1) (i32.const 1))))
    (if (i32.lt_s (local.get $e2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e2)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $e3 (call $scanDigitsAll (local.get $p0) (local.get $p1) (call $addIdx (local.get $e2) (i32.const 1))))
    (if (i32.lt_s (local.get $e3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $e3) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e3)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (call $addIdx (local.get $e3) (i32.const 1)))
    (if (i32.lt_s (local.get $pos) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $pos) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $pass (call $checkPreCharsWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSummaryVersionK3" (func $isSummaryVersionK3))

  ;; pure flow: isSafeTextCu
  (func $isSafeTextCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 43))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSafeTextCu" (func $isSafeTextCu))

  ;; pure flow: isSafeTextK3
  (func $isSafeTextK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isSafeTextCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSafeTextK3" (func $isSafeTextK3))

  ;; pure flow: isCpuFlagCu
  (func $isCpuFlagCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLowerCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isCpuFlagCu" (func $isCpuFlagCu))

  ;; pure flow: isCpuFlagK3
  (func $isCpuFlagK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isCpuFlagCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isCpuFlagK3" (func $isCpuFlagK3))

  ;; pure flow: isClaimedTokenCu
  (func $isClaimedTokenCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLowerCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isClaimedTokenCu" (func $isClaimedTokenCu))

  ;; pure flow: isClaimedTokenK3
  (func $isClaimedTokenK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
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
    (local.set $pos (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isClaimedTokenCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isClaimedTokenK3" (func $isClaimedTokenK3))

  ;; pure flow: isLowerAlnumUnderCu
  (func $isLowerAlnumUnderCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLowerCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerAlnumUnderCu" (func $isLowerAlnumUnderCu))

  ;; pure flow: scanCaseIdSegWindow
  (func $scanCaseIdSegWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $cont i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p3))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cont (call $isLowerAlnumUnderCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $out (call $keepUnless (local.get $out) (local.get $pos) (call $notBit (local.get $cont))))
        (local.set $pos (call $stepWhile (local.get $pos) (local.get $p3) (local.get $cont)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanCaseIdSegWindow" (func $scanCaseIdSegWindow))

  ;; pure flow: scanCaseIdSegAll
  (func $scanCaseIdSegAll (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $nextPos i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $nextPos (call $scanCaseIdSegWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $stopped (call $ltBit (local.get $nextPos) (local.get $limit)))
        (local.set $out (call $keepUnless (local.get $out) (local.get $nextPos) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanCaseIdSegAll" (func $scanCaseIdSegAll))

  ;; pure flow: isCaseIdK3
  (func $isCaseIdK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $isDot i32)
    (local $segStart i32)
    (local $segEnd i32)
    (local $emptySeg i32)
    (local $bad i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isLowerCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (call $scanCaseIdSegAll (local.get $p0) (local.get $p1) (i32.const 1)))
    (if (i32.ge_s (local.get $pos) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $isDot (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)) (i32.const 46)))
        (local.set $segStart (call $addIdx (local.get $pos) (i32.const 1)))
        (local.set $segEnd (call $scanCaseIdSegAll (local.get $p0) (local.get $p1) (local.get $segStart)))
        (local.set $emptySeg (call $eqBit (local.get $segEnd) (local.get $segStart)))
        (local.set $bad (call $keepUnless (local.get $emptySeg) (i32.const 1) (call $notBit (local.get $isDot))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (local.get $bad)))
        (local.set $pos (call $keepUnless (local.get $segEnd) (local.get $p1) (local.get $bad)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isCaseIdK3" (func $isCaseIdK3))

  ;; pure flow: isSha256HexLowerK3
  (func $isSha256HexLowerK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (i32.const 64)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isLowerHexCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (i32.const 64) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSha256HexLowerK3" (func $isSha256HexLowerK3))

  ;; pure flow: isToolNameK3
  (func $isToolNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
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
    (if (i32.eq (call $isLowerCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 1))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isClaimedTokenCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isToolNameK3" (func $isToolNameK3))

  ;; pure flow: isToolVersionRestCu
  (func $isToolVersionRestCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 43))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isToolVersionRestCu" (func $isToolVersionRestCu))

  ;; pure flow: isToolVersionK3
  (func $isToolVersionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isAlnumCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 1))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isToolVersionRestCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isToolVersionK3" (func $isToolVersionK3))

  ;; pure flow: isFlagNameRestCu
  (func $isFlagNameRestCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAlnumCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isFlagNameRestCu" (func $isFlagNameRestCu))

  ;; pure flow: isFlagValCu
  (func $isFlagValCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isSafeTextCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 44))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isFlagValCu" (func $isFlagValCu))

  ;; pure flow: flagPrefixEnd
  (func $flagPrefixEnd (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p1) (i32.const 2)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 45))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "flagPrefixEnd" (func $flagPrefixEnd))

  ;; pure flow: scanFlagNameEnd
  (func $scanFlagNameEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $cont i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p3))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cont (call $isFlagNameRestCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $out (call $keepUnless (local.get $out) (local.get $pos) (call $notBit (local.get $cont))))
        (local.set $pos (call $stepWhile (local.get $pos) (local.get $p3) (local.get $cont)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanFlagNameEnd" (func $scanFlagNameEnd))

  ;; pure flow: isComparisonFlagK3
  (func $isComparisonFlagK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $nameStart i32)
    (local $nameMaxEnd i32)
    (local $nameEnd i32)
    (local $valStart i32)
    (local $valLen i32)
    (local $pos i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $pass i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nameStart (call $flagPrefixEnd (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $nameStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $nameStart) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isAlnumCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $nameStart))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nameMaxEnd (call $minInt (local.get $p1) (call $addIdx (local.get $nameStart) (i32.const 48))))
    (local.set $nameEnd (call $scanFlagNameEnd (local.get $p0) (local.get $p1) (call $addIdx (local.get $nameStart) (i32.const 1)) (local.get $nameMaxEnd)))
    (if (i32.eq (local.get $nameEnd) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $nameEnd)) (i32.const 61))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $valStart (call $addIdx (local.get $nameEnd) (i32.const 1)))
    (if (i32.lt_s (local.get $valStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $valLen (call $subIdx (local.get $p1) (local.get $valStart)))
    (if (i32.lt_s (local.get $valLen) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $valLen) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $valStart))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $pass (call $isFlagValCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $ok (call $keepUnless (local.get $ok) (i32.const 0) (call $notBit (local.get $pass))))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (call $notBit (local.get $pass))))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $ok) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isComparisonFlagK3" (func $isComparisonFlagK3))

  ;; pure flow: isWordBoundaryBefore
  (func $isWordBoundaryBefore (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isWordCu (call $unitAt (local.get $p0) (local.get $p1) (call $addIdx (local.get $p2) (i32.const -1)))) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWordBoundaryBefore" (func $isWordBoundaryBefore))

  ;; pure flow: isWordBoundaryAfter
  (func $isWordBoundaryAfter (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isWordCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWordBoundaryAfter" (func $isWordBoundaryAfter))

  ;; pure flow: scanAlphaUnderWindow
  (func $scanAlphaUnderWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $cont i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p3))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cont (call $isAlphaUnderCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $out (call $keepUnless (local.get $out) (local.get $pos) (call $notBit (local.get $cont))))
        (local.set $pos (call $stepWhile (local.get $pos) (local.get $p3) (local.get $cont)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanAlphaUnderWindow" (func $scanAlphaUnderWindow))

  ;; pure flow: scanWordWindow
  (func $scanWordWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $cont i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $out (local.get $p3))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cont (call $isWordCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $out (call $keepUnless (local.get $out) (local.get $pos) (call $notBit (local.get $cont))))
        (local.set $pos (call $stepWhile (local.get $pos) (local.get $p3) (local.get $cont)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "scanWordWindow" (func $scanWordWindow))

  ;; pure flow: matchPercentVarAt
  (func $matchPercentVarAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $endPos i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $endW i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 37))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (call $addIdx (local.get $p2) (i32.const 1)))
    (if (i32.lt_s (local.get $pos) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $pos) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isAlphaUnderCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $endPos (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $endW (call $scanAlphaUnderWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $stopped (call $ltBit (local.get $endW) (local.get $limit)))
        (local.set $endPos (call $keepUnless (local.get $endPos) (local.get $endW) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (local.get $endPos)) (i32.const 37))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchPercentVarAt" (func $matchPercentVarAt))

  ;; pure flow: matchEnvAssignAt
  (func $matchEnvAssignAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $endPos i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $endW i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isWordBoundaryBefore (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isAlphaUnderCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (call $addIdx (local.get $p2) (i32.const 1)))
    (if (i32.lt_s (local.get $pos) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $endPos (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $endW (call $scanWordWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $stopped (call $ltBit (local.get $endW) (local.get $limit)))
        (local.set $endPos (call $keepUnless (local.get $endPos) (local.get $endW) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (local.get $endPos)) (i32.const 61))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchEnvAssignAt" (func $matchEnvAssignAt))

  ;; pure flow: matchDriveAt
  (func $matchDriveAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isWordBoundaryBefore (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isAlphaCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (call $addIdx (local.get $p2) (i32.const 1))) (i32.const 58))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchDriveAt" (func $matchDriveAt))

  ;; pure flow: scan1to3Digits
  (func $scan1to3Digits (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDigitCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDigitCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
      )
    )
    (if (i32.eq (call $isDigitCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))
  )
  (export "scan1to3Digits" (func $scan1to3Digits))

  ;; pure flow: matchIpv4At
  (func $matchIpv4At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $e1 i32)
    (local $e2 i32)
    (local $e3 i32)
    (local $e4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isWordBoundaryBefore (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $e1 (call $scan1to3Digits (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $e1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e1)) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $e2 (call $scan1to3Digits (local.get $p0) (local.get $p1) (call $addIdx (local.get $e1) (i32.const 1))))
    (if (i32.lt_s (local.get $e2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e2)) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $e3 (call $scan1to3Digits (local.get $p0) (local.get $p1) (call $addIdx (local.get $e2) (i32.const 1))))
    (if (i32.lt_s (local.get $e3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $e3)) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $e4 (call $scan1to3Digits (local.get $p0) (local.get $p1) (call $addIdx (local.get $e3) (i32.const 1))))
    (if (i32.lt_s (local.get $e4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordBoundaryAfter (local.get $p0) (local.get $p1) (local.get $e4))
  )
  (export "matchIpv4At" (func $matchIpv4At))

  ;; pure flow: matchIpv6PairAt
  (func $matchIpv6PairAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $limit i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $ch i32)
    (local $isColon i32)
    (local $notHex i32)
    (local $stop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 58))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $limit (call $minInt (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))))
    (local.set $pos (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $limit)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ch (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $isColon (call $eqBit (local.get $ch) (i32.const 58)))
        (local.set $notHex (call $notBit (call $isHexCu (local.get $ch))))
        (local.set $hit (call $keepUnless (local.get $hit) (i32.const 1) (local.get $isColon)))
        (local.set $stop (call $keepUnless (local.get $notHex) (i32.const 1) (local.get $isColon)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $limit) (local.get $stop)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "matchIpv6PairAt" (func $matchIpv6PairAt))

  ;; pure flow: isIdentifyingAt
  (func $isIdentifyingAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $c i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $c) (i32.const 92))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c) (i32.const 126))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c) (i32.const 36))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c) (i32.const 64))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c) (i32.const 37))
      (then
        (return (call $matchPercentVarAt (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $c) (i32.const 58))
      (then
        (return (call $matchIpv6PairAt (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (if (result i32) (i32.eq (call $isAlphaCu (local.get $c)) (i32.const 1)) (then (i32.eq (call $matchDriveAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isAlphaUnderCu (local.get $c)) (i32.const 1))
      (then
        (return (call $matchEnvAssignAt (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (call $isDigitCu (local.get $c)) (i32.const 1))
      (then
        (return (call $matchIpv4At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const 0)
  )
  (export "isIdentifyingAt" (func $isIdentifyingAt))

  ;; pure flow: scanIdentifyingWindow
  (func $scanIdentifyingWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $h i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $h (call $isIdentifyingAt (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $hit (call $keepUnless (local.get $hit) (i32.const 1) (local.get $h)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p3) (local.get $h)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "scanIdentifyingWindow" (func $scanIdentifyingWindow))

  ;; pure flow: isIdentifyingTextK3
  (func $isIdentifyingTextK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $h i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $h (call $scanIdentifyingWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $hit (call $keepUnless (local.get $hit) (i32.const 1) (local.get $h)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $h)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $hit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isIdentifyingTextK3" (func $isIdentifyingTextK3))

  ;; pure flow: matchJsonNamePrefixAt
  (func $matchJsonNamePrefixAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108856))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 34))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 34))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 58))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 34))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchJsonNamePrefixAt" (func $matchJsonNamePrefixAt))

  ;; pure flow: findNextQuoteWindow
  (func $findNextQuoteWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $h i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $found (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $h (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $pos)) (i32.const 34)))
        (local.set $found (call $keepUnless (local.get $found) (local.get $pos) (local.get $h)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p3) (local.get $h)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "findNextQuoteWindow" (func $findNextQuoteWindow))

  ;; pure flow: findNextQuoteAll
  (func $findNextQuoteAll (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $f i32)
    (local $hit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $found (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $f (call $findNextQuoteWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $hit (call $geBit (local.get $f) (i32.const 0)))
        (local.set $found (call $keepUnless (local.get $found) (local.get $f) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $hit)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "findNextQuoteAll" (func $findNextQuoteAll))

  ;; pure flow: jsonNameValStartAt
  (func $jsonNameValStartAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $valStart i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $matchJsonNamePrefixAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $valStart (call $addIdx (local.get $p2) (i32.const 8)))
    (if (i32.lt_s (local.get $valStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (call $findNextQuoteAll (local.get $p0) (local.get $p1) (local.get $valStart)) (i32.const 0))
      (then
        (return (local.get $valStart))
      )
    )
    (i32.const -1)
  )
  (export "jsonNameValStartAt" (func $jsonNameValStartAt))

  ;; pure flow: findJsonNameWindow
  (func $findJsonNameWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $vs i32)
    (local $hit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pos (local.get $p2))
    (local.set $found (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $vs (call $jsonNameValStartAt (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $hit (call $geBit (local.get $vs) (i32.const 0)))
        (local.set $found (call $keepUnless (local.get $found) (local.get $vs) (local.get $hit)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p3) (local.get $hit)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "findJsonNameWindow" (func $findJsonNameWindow))

  ;; pure flow: findJsonNameValueStart
  (func $findJsonNameValueStart (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $f i32)
    (local $hit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isValidRange (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $found (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $winLimit (local.get $pos) (local.get $p1)))
        (local.set $f (call $findJsonNameWindow (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $hit (call $geBit (local.get $f) (i32.const 0)))
        (local.set $found (call $keepUnless (local.get $found) (local.get $f) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $hit)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "findJsonNameValueStart" (func $findJsonNameValueStart))

  ;; pure flow: findJsonNameValueEnd
  (func $findJsonNameValueEnd (param $p0 i32) (param $p1 i32) (result i32)
    (local $valStart i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $valStart (call $findJsonNameValueStart (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $valStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $findNextQuoteAll (local.get $p0) (local.get $p1) (local.get $valStart))
  )
  (export "findJsonNameValueEnd" (func $findJsonNameValueEnd))

)