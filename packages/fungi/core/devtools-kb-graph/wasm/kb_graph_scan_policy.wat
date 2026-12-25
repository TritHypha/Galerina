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

  ;; pure flow: eqAt
  (func $eqAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3))) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqAt" (func $eqAt))

  ;; pure flow: addBitBounded
  (func $addBitBounded (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 67108864))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (local.get $p0)
  )
  (export "addBitBounded" (func $addBitBounded))

  ;; pure flow: minusOneBounded
  (func $minusOneBounded (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 1))
  )
  (export "minusOneBounded" (func $minusOneBounded))

  ;; pure flow: plusBounded
  (func $plusBounded (param $p0 i32) (param $p1 i32) (result i32)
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
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "plusBounded" (func $plusBounded))

  ;; pure flow: nonNegBit
  (func $nonNegBit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "nonNegBit" (func $nonNegBit))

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

  ;; pure flow: hitIndex
  (func $hitIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "hitIndex" (func $hitIndex))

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

  ;; pure flow: prevSearchIdx
  (func $prevSearchIdx (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 1))
  )
  (export "prevSearchIdx" (func $prevSearchIdx))

  ;; pure flow: isSpaceCu
  (func $isSpaceCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 9)) (then (i32.le_s (local.get $p0) (i32.const 13))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 160))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5760))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 8192)) (then (i32.le_s (local.get $p0) (i32.const 8202))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8239))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8287))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12288))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 65279))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSpaceCu" (func $isSpaceCu))

  ;; pure flow: isLineTermCu
  (func $isLineTermCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLineTermCu" (func $isLineTermCu))

  ;; pure flow: isWordCu
  (func $isWordCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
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
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWordCu" (func $isWordCu))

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

  ;; pure flow: isFileCharCu
  (func $isFileCharCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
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
  (export "isFileCharCu" (func $isFileCharCu))

  ;; pure flow: isWikiCharCu
  (func $isWikiCharCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isFileCharCu (local.get $p0)) (i32.const 1))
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
  (export "isWikiCharCu" (func $isWikiCharCu))

  ;; pure flow: isVersionCharCu
  (func $isVersionCharCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 44))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSpaceCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isVersionCharCu" (func $isVersionCharCu))

  ;; pure flow: isNonLfCu
  (func $isNonLfCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isNonLfCu" (func $isNonLfCu))

  ;; pure flow: isNonLineTermCu
  (func $isNonLineTermCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isLineTermCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isNonLineTermCu" (func $isNonLineTermCu))

  ;; pure flow: inClass
  (func $inClass (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $isSpaceCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $isUpperCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $isDigitCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $isFileCharCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (call $isWikiCharCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (call $isVersionCharCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (call $isNonLfCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (call $isNonLineTermCu (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "inClass" (func $inClass))

  ;; pure flow: scanClassWin
  (func $scanClassWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $i i32)
    (local $count i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $count (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $inClass (local.get $p4) (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $count (call $addBitBounded (local.get $count) (local.get $m)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (call $plusBounded (local.get $p2) (local.get $count))
  )
  (export "scanClassWin" (func $scanClassWin))

  ;; pure flow: scanClassEnd
  (func $scanClassEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $end i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $end (call $scanClassWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit) (local.get $p3)))
        (local.set $stopped (call $ltBit (local.get $end) (local.get $limit)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $end) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "scanClassEnd" (func $scanClassEnd))

  ;; pure flow: firstCuWin
  (func $firstCuWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (local.get $p4)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "firstCuWin" (func $firstCuWin))

  ;; pure flow: firstCuFrom
  (func $firstCuFrom (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $firstCuWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit) (local.get $p3)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "firstCuFrom" (func $firstCuFrom))

  ;; pure flow: wordTransitionBit
  (func $wordTransitionBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "wordTransitionBit" (func $wordTransitionBit))

  ;; pure flow: countWordsWin
  (func $countWordsWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $i i32)
    (local $prevSpace i32)
    (local $words i32)
    (local $__while_fuel_0 i32)
    (local $curSpace i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $prevSpace (local.get $p4))
    (local.set $words (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $curSpace (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $words (call $addBitBounded (local.get $words) (call $wordTransitionBit (local.get $prevSpace) (local.get $curSpace))))
        (local.set $prevSpace (local.get $curSpace))
        (local.set $i (call $addBitBounded (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $words)
  )
  (export "countWordsWin" (func $countWordsWin))

  ;; pure flow: countWords
  (func $countWords (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $prevSpace i32)
    (local $words i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $prevSpace (i32.const 1))
    (local.set $words (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $countWordsWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit) (local.get $prevSpace)))
        (local.set $words (call $plusBounded (local.get $words) (local.get $w)))
        (local.set $prevSpace (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (call $minusOneBounded (local.get $limit)))))
        (local.set $pos (local.get $limit))
        (br $while_loop_0)
      )
    )
    (local.get $words)
  )
  (export "countWords" (func $countWords))

  ;; pure flow: isLineStart
  (func $isLineStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isLineTermCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1))))
  )
  (export "isLineStart" (func $isLineStart))

  ;; pure flow: isHeadingBacktrackHit
  (func $isHeadingBacktrackHit (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $nextIdx i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isLineTermCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $nextIdx (call $plusBounded (local.get $p2) (i32.const 1)))
    (if (i32.eq (local.get $nextIdx) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (call $isLineTermCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $nextIdx)))
  )
  (export "isHeadingBacktrackHit" (func $isHeadingBacktrackHit))

  ;; pure flow: headingBacktrackStart
  (func $headingBacktrackStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $p i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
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
    (if (i32.ge_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $p (local.get $p3))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.lt_s (local.get $p) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $isHeadingBacktrackHit (local.get $p0) (local.get $p1) (local.get $p)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $p) (local.get $m)))
        (local.set $p (call $prevSearchIdx (local.get $p) (local.get $p2) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "headingBacktrackStart" (func $headingBacktrackStart))

  ;; pure flow: headingCapStartAt
  (func $headingCapStartAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $sStart i32)
    (local $sEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLineStart (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 35))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $sStart (call $plusBounded (local.get $p2) (i32.const 1)))
    (if (i32.lt_s (local.get $sStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $sEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $sStart) (i32.const 1)))
    (if (i32.le_s (local.get $sEnd) (local.get $sStart))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $sEnd) (local.get $p1))
      (then
        (if (i32.eq (call $isLineTermCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $sEnd))) (i32.const 0))
          (then
            (return (local.get $sEnd))
          )
        )
        (return (call $headingBacktrackStart (local.get $p0) (local.get $p1) (call $plusBounded (local.get $sStart) (i32.const 1)) (call $fungi_checked_sub_i32 (local.get $sEnd) (i32.const 1))))
      )
    )
    (call $headingBacktrackStart (local.get $p0) (local.get $p1) (call $plusBounded (local.get $sStart) (i32.const 1)) (call $fungi_checked_sub_i32 (local.get $sEnd) (i32.const 1)))
  )
  (export "headingCapStartAt" (func $headingCapStartAt))

  ;; pure flow: headingCaptureStartWin
  (func $headingCaptureStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $cap i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cap (call $headingCapStartAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $cap)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $cap) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "headingCaptureStartWin" (func $headingCaptureStartWin))

  ;; pure flow: headingCaptureStart
  (func $headingCaptureStart (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $headingCaptureStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "headingCaptureStart" (func $headingCaptureStart))

  ;; pure flow: headingCaptureEnd
  (func $headingCaptureEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8))
  )
  (export "headingCaptureEnd" (func $headingCaptureEnd))

  ;; pure flow: isVersionLabelAt
  (func $isVersionLabelAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 86)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 9) (i32.const 58)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 10) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 11) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isVersionLabelAt" (func $isVersionLabelAt))

  ;; pure flow: versionCapStartAt
  (func $versionCapStartAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $after i32)
    (local $capStart i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isVersionLabelAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $after (call $plusBounded (local.get $p2) (i32.const 12)))
    (if (i32.lt_s (local.get $after) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $capStart (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $after) (i32.const 1)))
    (if (i32.ge_s (local.get $capStart) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isVersionCharCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $capStart))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $capStart)
  )
  (export "versionCapStartAt" (func $versionCapStartAt))

  ;; pure flow: versionCaptureStartWin
  (func $versionCaptureStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $cap i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cap (call $versionCapStartAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $cap)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $cap) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "versionCaptureStartWin" (func $versionCaptureStartWin))

  ;; pure flow: versionCaptureStart
  (func $versionCaptureStart (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $versionCaptureStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "versionCaptureStart" (func $versionCaptureStart))

  ;; pure flow: versionCaptureEnd
  (func $versionCaptureEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6))
  )
  (export "versionCaptureEnd" (func $versionCaptureEnd))

  ;; pure flow: isStatusLabelAt
  (func $isStatusLabelAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 83)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 58)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 9) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 10) (i32.const 42)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isStatusLabelAt" (func $isStatusLabelAt))

  ;; pure flow: statusBacktrackStart
  (func $statusBacktrackStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $p i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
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
    (if (i32.ge_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $p (local.get $p3))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.lt_s (local.get $p) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $isNonLfCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p))))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $p) (local.get $m)))
        (local.set $p (call $prevSearchIdx (local.get $p) (local.get $p2) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "statusBacktrackStart" (func $statusBacktrackStart))

  ;; pure flow: statusCapStartAt
  (func $statusCapStartAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $after i32)
    (local $sEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isStatusLabelAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $after (call $plusBounded (local.get $p2) (i32.const 11)))
    (if (i32.lt_s (local.get $after) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $sEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $after) (i32.const 1)))
    (if (i32.le_s (local.get $sEnd) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $sEnd) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $sEnd) (local.get $p1))
      (then
        (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $sEnd)) (i32.const 10))
          (then
            (return (local.get $sEnd))
          )
        )
        (return (call $statusBacktrackStart (local.get $p0) (local.get $p1) (local.get $after) (call $fungi_checked_sub_i32 (local.get $sEnd) (i32.const 1))))
      )
    )
    (call $statusBacktrackStart (local.get $p0) (local.get $p1) (local.get $after) (call $fungi_checked_sub_i32 (local.get $sEnd) (i32.const 1)))
  )
  (export "statusCapStartAt" (func $statusCapStartAt))

  ;; pure flow: statusCaptureStartWin
  (func $statusCaptureStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $cap i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cap (call $statusCapStartAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $cap)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $cap) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "statusCaptureStartWin" (func $statusCaptureStartWin))

  ;; pure flow: statusCaptureStart
  (func $statusCaptureStart (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $statusCaptureStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "statusCaptureStart" (func $statusCaptureStart))

  ;; pure flow: statusCaptureEnd
  (func $statusCaptureEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7))
  )
  (export "statusCaptureEnd" (func $statusCaptureEnd))

  ;; pure flow: isWordBoundaryAt
  (func $isWordBoundaryAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.lt_s (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $isWordCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1)))) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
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
  (export "isWordBoundaryAt" (func $isWordBoundaryAt))

  ;; pure flow: layerCodeAt
  (func $layerCodeAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $after i32)
    (local $tok i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 76)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $after (call $plusBounded (local.get $p2) (i32.const 5)))
    (if (i32.lt_s (local.get $after) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $tok (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $after) (i32.const 1)))
    (if (i32.le_s (local.get $tok) (local.get $after))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (local.get $tok)))
    (if (i32.eq (local.get $c0) (i32.const 48))
      (then
        (if (i32.eq (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $tok) (i32.const 1)) (i32.const 1)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 49))
      (then
        (if (i32.eq (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $tok) (i32.const 1)) (i32.const 1)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 51))
      (then
        (if (i32.eq (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $tok) (i32.const 1)) (i32.const 1)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 50))
      (then
        (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $tok) (i32.const 1))))
        (if (i32.eq (local.get $c1) (i32.const 65))
          (then
            (if (i32.eq (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $tok) (i32.const 2)) (i32.const 1)) (i32.const 1))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $c1) (i32.const 66))
          (then
            (if (i32.eq (call $isWordBoundaryAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $tok) (i32.const 2)) (i32.const 1)) (i32.const 1))
              (then
                (return (i32.const 3))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "layerCodeAt" (func $layerCodeAt))

  ;; pure flow: layerMatchCodeWin
  (func $layerMatchCodeWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $code i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $code (call $layerCodeAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $code)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $code) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "layerMatchCodeWin" (func $layerMatchCodeWin))

  ;; pure flow: layerMatchCode
  (func $layerMatchCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $layerMatchCodeWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "layerMatchCode" (func $layerMatchCode))

  ;; pure flow: fungiCodeEnd
  (func $fungiCodeEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $uStart i32)
    (local $uEnd i32)
    (local $dStart i32)
    (local $dEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 70)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 85)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 78)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 71)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 73)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $uStart (call $plusBounded (local.get $p2) (i32.const 6)))
    (if (i32.lt_s (local.get $uStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $uEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $uStart) (i32.const 2)))
    (if (i32.le_s (local.get $uEnd) (local.get $uStart))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $uEnd)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $dStart (call $plusBounded (local.get $uEnd) (i32.const 1)))
    (if (i32.lt_s (local.get $dStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $dEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $dStart) (i32.const 3)))
    (if (i32.le_s (local.get $dEnd) (local.get $dStart))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $dEnd)
  )
  (export "fungiCodeEnd" (func $fungiCodeEnd))

  ;; pure flow: nextFungiCodeStartWin
  (func $nextFungiCodeStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $fungiCodeEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextFungiCodeStartWin" (func $nextFungiCodeStartWin))

  ;; pure flow: nextFungiCodeStart
  (func $nextFungiCodeStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextFungiCodeStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextFungiCodeStart" (func $nextFungiCodeStart))

  ;; pure flow: isDotMdAt
  (func $isDotMdAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 46)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDotMdAt" (func $isDotMdAt))

  ;; pure flow: lastDotMd
  (func $lastDotMd (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $j i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $j (call $fungi_checked_sub_i32 (local.get $p3) (i32.const 3)))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.lt_s (local.get $j) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $isDotMdAt (local.get $p0) (local.get $p1) (local.get $j)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $j) (local.get $m)))
        (local.set $j (call $prevSearchIdx (local.get $j) (local.get $p2) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "lastDotMd" (func $lastDotMd))

  ;; pure flow: mdLinkEnd
  (func $mdLinkEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $closeBr i32)
    (local $openPa i32)
    (local $targetStart i32)
    (local $closePa i32)
    (local $dot i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 91))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $closeBr (call $firstCuFrom (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 1)) (i32.const 93)))
    (if (i32.lt_s (local.get $closeBr) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $openPa (call $plusBounded (local.get $closeBr) (i32.const 1)))
    (if (i32.lt_s (local.get $openPa) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $openPa)) (i32.const 40))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $targetStart (call $plusBounded (local.get $closeBr) (i32.const 2)))
    (if (i32.lt_s (local.get $targetStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $closePa (call $firstCuFrom (local.get $p0) (local.get $p1) (local.get $targetStart) (i32.const 41)))
    (if (i32.lt_s (local.get $closePa) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $dot (call $lastDotMd (local.get $p0) (local.get $p1) (call $plusBounded (local.get $targetStart) (i32.const 1)) (local.get $closePa)))
    (if (i32.lt_s (local.get $dot) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $closePa) (i32.const 1))
  )
  (export "mdLinkEnd" (func $mdLinkEnd))

  ;; pure flow: nextMdLinkStartWin
  (func $nextMdLinkStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $mdLinkEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextMdLinkStartWin" (func $nextMdLinkStartWin))

  ;; pure flow: nextMdLinkStart
  (func $nextMdLinkStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextMdLinkStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextMdLinkStart" (func $nextMdLinkStart))

  ;; pure flow: mdLinkTextEnd
  (func $mdLinkTextEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (call $firstCuFrom (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 1)) (i32.const 93))
  )
  (export "mdLinkTextEnd" (func $mdLinkTextEnd))

  ;; pure flow: mdLinkTargetStart
  (func $mdLinkTargetStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $closeBr i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $closeBr (call $mdLinkTextEnd (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $closeBr) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $closeBr) (i32.const 2))
  )
  (export "mdLinkTargetStart" (func $mdLinkTargetStart))

  ;; pure flow: mdLinkTargetEnd
  (func $mdLinkTargetEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $targetStart i32)
    (local $closePa i32)
    (local $dot i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $targetStart (call $mdLinkTargetStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $targetStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $closePa (call $firstCuFrom (local.get $p0) (local.get $p1) (local.get $targetStart) (i32.const 41)))
    (if (i32.lt_s (local.get $closePa) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $dot (call $lastDotMd (local.get $p0) (local.get $p1) (call $plusBounded (local.get $targetStart) (i32.const 1)) (local.get $closePa)))
    (if (i32.lt_s (local.get $dot) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $dot) (i32.const 3))
  )
  (export "mdLinkTargetEnd" (func $mdLinkTargetEnd))

  ;; pure flow: backtickMdEnd
  (func $backtickMdEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $nameStart i32)
    (local $nameEnd i32)
    (local $closeTick i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 96))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nameStart (call $plusBounded (local.get $p2) (i32.const 1)))
    (if (i32.lt_s (local.get $nameStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nameEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $nameStart) (i32.const 4)))
    (if (i32.le_s (local.get $nameEnd) (local.get $nameStart))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDotMdAt (local.get $p0) (local.get $p1) (local.get $nameEnd)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $closeTick (call $plusBounded (local.get $nameEnd) (i32.const 3)))
    (if (i32.lt_s (local.get $closeTick) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $closeTick)) (i32.const 96))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $closeTick) (i32.const 1))
  )
  (export "backtickMdEnd" (func $backtickMdEnd))

  ;; pure flow: nextBacktickMdStartWin
  (func $nextBacktickMdStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $backtickMdEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextBacktickMdStartWin" (func $nextBacktickMdStartWin))

  ;; pure flow: nextBacktickMdStart
  (func $nextBacktickMdStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextBacktickMdStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextBacktickMdStart" (func $nextBacktickMdStart))

  ;; pure flow: seeMdCaptureStart
  (func $seeMdCaptureStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $c0 i32)
    (local $afterSee i32)
    (local $spStart i32)
    (local $capStart i32)
    (local $nameEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.ne (local.get $c0) (i32.const 83))
      (then
        (if (i32.ne (local.get $c0) (i32.const 115))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 101)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 101)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $afterSee (call $plusBounded (local.get $p2) (i32.const 3)))
        (local.set $spStart (call $plusBounded (local.get $afterSee) (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $afterSee)) (i32.const 58))))
        (local.set $capStart (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $spStart) (i32.const 1)))
        (if (i32.le_s (local.get $capStart) (local.get $spStart))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $nameEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $capStart) (i32.const 4)))
        (if (i32.le_s (local.get $nameEnd) (local.get $capStart))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $isDotMdAt (local.get $p0) (local.get $p1) (local.get $nameEnd)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (local.get $capStart))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $afterSee (call $plusBounded (local.get $p2) (i32.const 3)))
    (local.set $spStart (call $plusBounded (local.get $afterSee) (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $afterSee)) (i32.const 58))))
    (local.set $capStart (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $spStart) (i32.const 1)))
    (if (i32.le_s (local.get $capStart) (local.get $spStart))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nameEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $capStart) (i32.const 4)))
    (if (i32.le_s (local.get $nameEnd) (local.get $capStart))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDotMdAt (local.get $p0) (local.get $p1) (local.get $nameEnd)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $capStart)
  )
  (export "seeMdCaptureStart" (func $seeMdCaptureStart))

  ;; pure flow: seeMdEnd
  (func $seeMdEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $capStart i32)
    (local $nameEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $capStart (call $seeMdCaptureStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $capStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nameEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $capStart) (i32.const 4)))
    (if (i32.le_s (local.get $nameEnd) (local.get $capStart))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $nameEnd) (i32.const 3))
  )
  (export "seeMdEnd" (func $seeMdEnd))

  ;; pure flow: nextSeeMdStartWin
  (func $nextSeeMdStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $cap i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cap (call $seeMdCaptureStart (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $cap)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextSeeMdStartWin" (func $nextSeeMdStartWin))

  ;; pure flow: nextSeeMdStart
  (func $nextSeeMdStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextSeeMdStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextSeeMdStart" (func $nextSeeMdStart))

  ;; pure flow: wikilinkEnd
  (func $wikilinkEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $bodyStart i32)
    (local $bodyEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 91)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 91)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bodyStart (call $plusBounded (local.get $p2) (i32.const 2)))
    (if (i32.lt_s (local.get $bodyStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bodyEnd (call $scanClassEnd (local.get $p0) (local.get $p1) (local.get $bodyStart) (i32.const 5)))
    (if (i32.le_s (local.get $bodyEnd) (local.get $bodyStart))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $bodyEnd) (i32.const 0) (i32.const 93)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $bodyEnd) (i32.const 1) (i32.const 93)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $bodyEnd) (i32.const 2))
  )
  (export "wikilinkEnd" (func $wikilinkEnd))

  ;; pure flow: nextWikilinkStartWin
  (func $nextWikilinkStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $wikilinkEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextWikilinkStartWin" (func $nextWikilinkStartWin))

  ;; pure flow: nextWikilinkStart
  (func $nextWikilinkStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextWikilinkStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextWikilinkStart" (func $nextWikilinkStart))

)