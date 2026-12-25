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

  ;; pure flow: orBit
  (func $orBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (i32.const 0)
  )
  (export "orBit" (func $orBit))

  ;; pure flow: andBit
  (func $andBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "andBit" (func $andBit))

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

  ;; pure flow: isIdentStartCu
  (func $isIdentStartCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
  (export "isIdentStartCu" (func $isIdentStartCu))

  ;; pure flow: isIdentCu
  (func $isIdentCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isIdentStartCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isIdentCu" (func $isIdentCu))

  ;; pure flow: cardKw0At
  (func $cardKw0At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw0At" (func $cardKw0At))

  ;; pure flow: cardKw1At
  (func $cardKw1At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw1At" (func $cardKw1At))

  ;; pure flow: cardKw2At
  (func $cardKw2At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw2At" (func $cardKw2At))

  ;; pure flow: cardKw3At
  (func $cardKw3At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw3At" (func $cardKw3At))

  ;; pure flow: cardKw4At
  (func $cardKw4At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw4At" (func $cardKw4At))

  ;; pure flow: cardKw5At
  (func $cardKw5At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw5At" (func $cardKw5At))

  ;; pure flow: cardKw6At
  (func $cardKw6At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw6At" (func $cardKw6At))

  ;; pure flow: cardKw7At
  (func $cardKw7At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 50))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw7At" (func $cardKw7At))

  ;; pure flow: cardKw8At
  (func $cardKw8At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw8At" (func $cardKw8At))

  ;; pure flow: cardKw9At
  (func $cardKw9At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw9At" (func $cardKw9At))

  ;; pure flow: cardKw10At
  (func $cardKw10At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw10At" (func $cardKw10At))

  ;; pure flow: cardKw11At
  (func $cardKw11At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 20)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 17))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 18))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 19))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cardKw11At" (func $cardKw11At))

  ;; pure flow: payKw0At
  (func $payKw0At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 121))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw0At" (func $payKw0At))

  ;; pure flow: payKw1At
  (func $payKw1At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw1At" (func $payKw1At))

  ;; pure flow: payKw2At
  (func $payKw2At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw2At" (func $payKw2At))

  ;; pure flow: payKw3At
  (func $payKw3At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw3At" (func $payKw3At))

  ;; pure flow: payKw4At
  (func $payKw4At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw4At" (func $payKw4At))

  ;; pure flow: payKw5At
  (func $payKw5At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw5At" (func $payKw5At))

  ;; pure flow: payKw6At
  (func $payKw6At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw6At" (func $payKw6At))

  ;; pure flow: payKw7At
  (func $payKw7At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw7At" (func $payKw7At))

  ;; pure flow: payKw8At
  (func $payKw8At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw8At" (func $payKw8At))

  ;; pure flow: payKw9At
  (func $payKw9At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw9At" (func $payKw9At))

  ;; pure flow: payKw10At
  (func $payKw10At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payKw10At" (func $payKw10At))

  ;; pure flow: payType0At
  (func $payType0At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 121))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 82))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 113))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payType0At" (func $payType0At))

  ;; pure flow: payType1At
  (func $payType1At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 67))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payType1At" (func $payType1At))

  ;; pure flow: payType2At
  (func $payType2At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 66))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "payType2At" (func $payType2At))

  ;; pure flow: containsCardKeywordK3
  (func $containsCardKeywordK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_1 i32)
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
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $i (local.get $pos))
        (local.set $hit (i32.const 0))
        (block $while_exit_1
          (loop $while_loop_1
            (br_if $while_exit_1 (i32.ge_s (local.get $i) (local.get $limit)))
            (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
            (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
            (local.set $m (i32.const 0))
            (local.set $m (call $orBit (local.get $m) (call $cardKw0At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw1At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw2At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw3At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw4At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw5At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw6At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw7At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw8At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw9At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw10At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $cardKw11At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $hit (call $orBit (local.get $hit) (local.get $m)))
            (local.set $i (call $nextSearchIdx (local.get $i) (local.get $limit) (local.get $m)))
            (br $while_loop_1)
          )
        )
        (local.set $anyHit (call $orBit (local.get $anyHit) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $anyHit)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsCardKeywordK3" (func $containsCardKeywordK3))

  ;; pure flow: containsPaymentKeywordK3
  (func $containsPaymentKeywordK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_1 i32)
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
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $i (local.get $pos))
        (local.set $hit (i32.const 0))
        (block $while_exit_1
          (loop $while_loop_1
            (br_if $while_exit_1 (i32.ge_s (local.get $i) (local.get $limit)))
            (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
            (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
            (local.set $m (i32.const 0))
            (local.set $m (call $orBit (local.get $m) (call $payKw0At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw1At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw2At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw3At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw4At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw5At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw6At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw7At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw8At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw9At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payKw10At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $hit (call $orBit (local.get $hit) (local.get $m)))
            (local.set $i (call $nextSearchIdx (local.get $i) (local.get $limit) (local.get $m)))
            (br $while_loop_1)
          )
        )
        (local.set $anyHit (call $orBit (local.get $anyHit) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $anyHit)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsPaymentKeywordK3" (func $containsPaymentKeywordK3))

  ;; pure flow: containsPaymentTypeK3
  (func $containsPaymentTypeK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_1 i32)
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
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $i (local.get $pos))
        (local.set $hit (i32.const 0))
        (block $while_exit_1
          (loop $while_loop_1
            (br_if $while_exit_1 (i32.ge_s (local.get $i) (local.get $limit)))
            (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
            (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
            (local.set $m (i32.const 0))
            (local.set $m (call $orBit (local.get $m) (call $payType0At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payType1At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $m (call $orBit (local.get $m) (call $payType2At (local.get $p0) (local.get $p1) (local.get $i))))
            (local.set $hit (call $orBit (local.get $hit) (local.get $m)))
            (local.set $i (call $nextSearchIdx (local.get $i) (local.get $limit) (local.get $m)))
            (br $while_loop_1)
          )
        )
        (local.set $anyHit (call $orBit (local.get $anyHit) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $anyHit)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsPaymentTypeK3" (func $containsPaymentTypeK3))

  ;; pure flow: cardKwIdAt
  (func $cardKwIdAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (call $cardKw0At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (call $cardKw1At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 2))
      (then
        (return (call $cardKw2At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 3))
      (then
        (return (call $cardKw3At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 4))
      (then
        (return (call $cardKw4At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 5))
      (then
        (return (call $cardKw5At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 6))
      (then
        (return (call $cardKw6At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 7))
      (then
        (return (call $cardKw7At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 8))
      (then
        (return (call $cardKw8At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 9))
      (then
        (return (call $cardKw9At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 10))
      (then
        (return (call $cardKw10At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 11))
      (then
        (return (call $cardKw11At (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const 0)
  )
  (export "cardKwIdAt" (func $cardKwIdAt))

  ;; pure flow: containsCardKwIdK3
  (func $containsCardKwIdK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_1 i32)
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
    (if (i32.gt_s (local.get $p2) (i32.const 11))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $i (local.get $pos))
        (local.set $hit (i32.const 0))
        (block $while_exit_1
          (loop $while_loop_1
            (br_if $while_exit_1 (i32.ge_s (local.get $i) (local.get $limit)))
            (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
            (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
            (local.set $m (call $cardKwIdAt (local.get $p0) (local.get $p1) (local.get $i) (local.get $p2)))
            (local.set $hit (call $orBit (local.get $hit) (local.get $m)))
            (local.set $i (call $nextSearchIdx (local.get $i) (local.get $limit) (local.get $m)))
            (br $while_loop_1)
          )
        )
        (local.set $anyHit (call $orBit (local.get $anyHit) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $anyHit)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsCardKwIdK3" (func $containsCardKwIdK3))

  ;; pure flow: containsPanLikeK3
  (func $containsPanLikeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $containsCardKwIdK3 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $containsCardKwIdK3 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $containsCardKwIdK3 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $containsCardKwIdK3 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsPanLikeK3" (func $containsPanLikeK3))

  ;; pure flow: firstCuFrom
  (func $firstCuFrom (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $i i32)
    (local $w i32)
    (local $__while_fuel_1 i32)
    (local $m i32)
    (local $found i32)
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
        (local.set $i (local.get $pos))
        (local.set $w (i32.const -1))
        (block $while_exit_1
          (loop $while_loop_1
            (br_if $while_exit_1 (i32.ge_s (local.get $i) (local.get $limit)))
            (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
            (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
            (local.set $m (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (local.get $p3)))
            (local.set $w (call $keepUnless (local.get $w) (local.get $i) (call $andBit (local.get $m) (call $eqBit (local.get $w) (i32.const -1)))))
            (local.set $i (call $nextSearchIdx (local.get $i) (local.get $limit) (local.get $m)))
            (br $while_loop_1)
          )
        )
        (local.set $hit (call $keepUnless (local.get $hit) (local.get $w) (call $andBit (call $eqBit (local.get $hit) (i32.const -1)) (call $notBit (call $eqBit (local.get $w) (i32.const -1))))))
        (local.set $found (i32.const 0))
        (local.set $found (call $notBit (call $eqBit (local.get $hit) (i32.const -1))))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $found)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "firstCuFrom" (func $firstCuFrom))

  ;; pure flow: bindingSliceEnd
  (func $bindingSliceEnd (param $p0 i32) (param $p1 i32) (result i32)
    (local $colonIdx i32)
    (local $spaceIdx i32)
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
    (local.set $colonIdx (call $firstCuFrom (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 58)))
    (if (i32.gt_s (local.get $colonIdx) (i32.const 0))
      (then
        (return (local.get $colonIdx))
      )
    )
    (local.set $spaceIdx (call $firstCuFrom (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 32)))
    (if (i32.gt_s (local.get $spaceIdx) (i32.const 0))
      (then
        (return (local.get $spaceIdx))
      )
    )
    (local.get $p1)
  )
  (export "bindingSliceEnd" (func $bindingSliceEnd))

  ;; pure flow: isFlowNameIdentK3
  (func $isFlowNameIdentK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $bad i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.eq (call $isIdentStartCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 1))
    (local.set $bad (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $isIdentCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $bad (call $orBit (local.get $bad) (call $notBit (local.get $ok))))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p1) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isFlowNameIdentK3" (func $isFlowNameIdentK3))

  ;; pure flow: skipSpace
  (func $skipSpace (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $stop i32)
    (local $stopped i32)
    (local $__while_fuel_0 i32)
    (local $sp i32)
    (local $firstStop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $stop (local.get $p1))
    (local.set $stopped (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $sp (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $firstStop (call $andBit (call $notBit (local.get $sp)) (call $notBit (local.get $stopped))))
        (local.set $stop (call $keepUnless (local.get $stop) (local.get $i) (local.get $firstStop)))
        (local.set $stopped (call $orBit (local.get $stopped) (call $notBit (local.get $sp))))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p1) (local.get $sp)))
        (br $while_loop_0)
      )
    )
    (call $keepUnless (local.get $p1) (local.get $stop) (local.get $stopped))
  )
  (export "skipSpace" (func $skipSpace))

  ;; pure flow: lit_secureAt
  (func $lit_secureAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_secureAt" (func $lit_secureAt))

  ;; pure flow: lit_guardedAt
  (func $lit_guardedAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_guardedAt" (func $lit_guardedAt))

  ;; pure flow: lit_pureAt
  (func $lit_pureAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_pureAt" (func $lit_pureAt))

  ;; pure flow: lit_flowAt
  (func $lit_flowAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_flowAt" (func $lit_flowAt))

  ;; pure flow: lit_authorityAt
  (func $lit_authorityAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_authorityAt" (func $lit_authorityAt))

  ;; pure flow: lit_targetAt
  (func $lit_targetAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_targetAt" (func $lit_targetAt))

  ;; pure flow: lit_tlsAt
  (func $lit_tlsAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_tlsAt" (func $lit_tlsAt))

  ;; pure flow: lit_validateAt
  (func $lit_validateAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_validateAt" (func $lit_validateAt))

  ;; pure flow: lit_sanitizeAt
  (func $lit_sanitizeAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 122))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_sanitizeAt" (func $lit_sanitizeAt))

  ;; pure flow: lit_checkAt
  (func $lit_checkAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_checkAt" (func $lit_checkAt))

  ;; pure flow: lit_verifyAt
  (func $lit_verifyAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_verifyAt" (func $lit_verifyAt))

  ;; pure flow: lit_parseAt
  (func $lit_parseAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_parseAt" (func $lit_parseAt))

  ;; pure flow: lit_decodeAt
  (func $lit_decodeAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "lit_decodeAt" (func $lit_decodeAt))

  ;; pure flow: gateDot0At
  (func $gateDot0At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gateDot0At" (func $gateDot0At))

  ;; pure flow: gateDot1At
  (func $gateDot1At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 122))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gateDot1At" (func $gateDot1At))

  ;; pure flow: gateDot2At
  (func $gateDot2At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gateDot2At" (func $gateDot2At))

  ;; pure flow: gateDot3At
  (func $gateDot3At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gateDot3At" (func $gateDot3At))

  ;; pure flow: gateDot4At
  (func $gateDot4At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gateDot4At" (func $gateDot4At))

  ;; pure flow: gateDot5At
  (func $gateDot5At (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "gateDot5At" (func $gateDot5At))

  ;; pure flow: hayUnit
  (func $hayUnit (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (call $unitAt (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)) (local.get $p1) (local.get $p2))
  )
  (export "hayUnit" (func $hayUnit))

  ;; pure flow: nameMatchAt
  (func $nameMatchAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $k i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $a i32)
    (local $bcu i32)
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
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $k (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $k) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $a (call $hayUnit (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $k))))
        (local.set $bcu (call $unitAt (i32.const 0) (local.get $p3) (local.get $k)))
        (local.set $ok (call $andBit (local.get $ok) (call $eqBit (local.get $a) (local.get $bcu))))
        (local.set $k (call $fungi_checked_add_i32 (local.get $k) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "nameMatchAt" (func $nameMatchAt))

  ;; pure flow: haySkipSpace
  (func $haySkipSpace (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $stop i32)
    (local $stopped i32)
    (local $__while_fuel_0 i32)
    (local $sp i32)
    (local $firstStop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $stop (local.get $p1))
    (local.set $stopped (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $sp (call $isSpaceCu (call $hayUnit (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $firstStop (call $andBit (call $notBit (local.get $sp)) (call $notBit (local.get $stopped))))
        (local.set $stop (call $keepUnless (local.get $stop) (local.get $i) (local.get $firstStop)))
        (local.set $stopped (call $orBit (local.get $stopped) (call $notBit (local.get $sp))))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p1) (local.get $sp)))
        (br $while_loop_0)
      )
    )
    (call $keepUnless (local.get $p1) (local.get $stop) (local.get $stopped))
  )
  (export "haySkipSpace" (func $haySkipSpace))

  ;; pure flow: flowTailAt
  (func $flowTailAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $afterFlow i32)
    (local $j i32)
    (local $k i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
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
    (if (i32.eq (call $lit_flowAt (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterFlow (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))
    (if (i32.ge_s (local.get $afterFlow) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSpaceCu (call $hayUnit (local.get $p0) (local.get $p1) (local.get $afterFlow))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $j (call $haySkipSpace (local.get $p0) (local.get $p1) (local.get $afterFlow)))
    (if (i32.eq (call $nameMatchAt (local.get $p0) (local.get $p1) (local.get $j) (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $j) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $j) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $k (call $haySkipSpace (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $j) (local.get $p3))))
    (if (i32.ge_s (local.get $k) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $hayUnit (local.get $p0) (local.get $p1) (local.get $k)) (i32.const 40))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "flowTailAt" (func $flowTailAt))

  ;; pure flow: prefixFlowAt
  (func $prefixFlowAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $after i32)
    (local $j i32)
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
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $after (call $fungi_checked_add_i32 (local.get $p2) (local.get $p4)))
    (if (i32.ge_s (local.get $after) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSpaceCu (call $hayUnit (local.get $p0) (local.get $p1) (local.get $after))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $j (call $haySkipSpace (local.get $p0) (local.get $p1) (local.get $after)))
    (call $flowTailAt (local.get $p0) (local.get $p1) (local.get $j) (local.get $p3))
  )
  (export "prefixFlowAt" (func $prefixFlowAt))

  ;; pure flow: flowDeclStartsAt
  (func $flowDeclStartsAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $flowTailAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $lit_secureAt (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (call $prefixFlowAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (i32.const 6)))
      )
    )
    (if (i32.eq (call $lit_guardedAt (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (call $prefixFlowAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (i32.const 7)))
      )
    )
    (if (i32.eq (call $lit_pureAt (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (call $prefixFlowAt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (i32.const 4)))
      )
    )
    (i32.const 0)
  )
  (export "flowDeclStartsAt" (func $flowDeclStartsAt))

  ;; pure flow: findFlowDeclStart
  (func $findFlowDeclStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $i i32)
    (local $w i32)
    (local $__while_fuel_1 i32)
    (local $m i32)
    (local $found i32)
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
    (if (i32.le_s (local.get $p2) (i32.const 0))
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
        (local.set $i (local.get $pos))
        (local.set $w (i32.const -1))
        (block $while_exit_1
          (loop $while_loop_1
            (br_if $while_exit_1 (i32.ge_s (local.get $i) (local.get $limit)))
            (local.set $__while_fuel_1 (i32.add (local.get $__while_fuel_1) (i32.const 1)))
            (if (i32.gt_u (local.get $__while_fuel_1) (i32.const 100000)) (then unreachable))
            (local.set $m (call $flowDeclStartsAt (local.get $p0) (local.get $p1) (local.get $i) (local.get $p2)))
            (local.set $w (call $keepUnless (local.get $w) (local.get $i) (call $andBit (local.get $m) (call $eqBit (local.get $w) (i32.const -1)))))
            (local.set $i (call $nextSearchIdx (local.get $i) (local.get $limit) (local.get $m)))
            (br $while_loop_1)
          )
        )
        (local.set $hit (call $keepUnless (local.get $hit) (local.get $w) (call $andBit (call $eqBit (local.get $hit) (i32.const -1)) (call $notBit (call $eqBit (local.get $w) (i32.const -1))))))
        (local.set $found (call $notBit (call $eqBit (local.get $hit) (i32.const -1))))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $found)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "findFlowDeclStart" (func $findFlowDeclStart))

  ;; pure flow: authorityBodyStartAt
  (func $authorityBodyStartAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $j i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $lit_authorityAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $j (call $skipSpace (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))))
    (if (i32.ge_s (local.get $j) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $j)) (i32.const 123))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $j) (i32.const 1))
  )
  (export "authorityBodyStartAt" (func $authorityBodyStartAt))

  ;; pure flow: authorityCapture
  (func $authorityCapture (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $body i32)
    (local $ok i32)
    (local $close i32)
    (local $closed i32)
    (local $take i32)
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
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $body (call $authorityBodyStartAt (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $ok (i32.const 0))
        (local.set $ok (call $notBit (call $eqBit (local.get $body) (i32.const -1))))
        (local.set $close (i32.const -1))
        (local.set $close (call $firstCuFrom (local.get $p0) (local.get $p1) (local.get $body) (i32.const 125)))
        (local.set $closed (call $andBit (local.get $ok) (call $notBit (call $eqBit (local.get $close) (i32.const -1)))))
        (local.set $take (call $andBit (local.get $closed) (call $eqBit (local.get $hit) (i32.const -1))))
        (local.set $hit (call $keepUnless (local.get $hit) (local.get $body) (local.get $take)))
        (local.set $pos (call $nextSearchIdx (local.get $pos) (local.get $p1) (local.get $take)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "authorityCapture" (func $authorityCapture))

  ;; pure flow: authorityCaptureEnd
  (func $authorityCaptureEnd (param $p0 i32) (param $p1 i32) (result i32)
    (local $body i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $body (call $authorityCapture (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $body) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $firstCuFrom (local.get $p0) (local.get $p1) (local.get $body) (i32.const 125))
  )
  (export "authorityCaptureEnd" (func $authorityCaptureEnd))

  ;; pure flow: targetTlsAt
  (func $targetTlsAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $j i32)
    (local $close i32)
    (local $end i32)
    (local $k i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $lit_targetAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $j (call $skipSpace (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))))
    (if (i32.ge_s (local.get $j) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $j)) (i32.const 123))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $close (call $firstCuFrom (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $j) (i32.const 1)) (i32.const 125)))
    (local.set $end (local.get $p1))
    (local.set $end (call $keepUnless (local.get $end) (local.get $close) (call $notBit (call $eqBit (local.get $close) (i32.const -1)))))
    (local.set $k (call $fungi_checked_add_i32 (local.get $j) (i32.const 1)))
    (local.set $found (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $k) (local.get $end)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $orBit (local.get $found) (call $lit_tlsAt (local.get $p0) (local.get $p1) (local.get $k))))
        (local.set $k (call $fungi_checked_add_i32 (local.get $k) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "targetTlsAt" (func $targetTlsAt))

  ;; pure flow: hasTargetTlsK3
  (func $hasTargetTlsK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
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
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $anyHit (call $orBit (local.get $anyHit) (call $targetTlsAt (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $pos (call $fungi_checked_add_i32 (local.get $pos) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "hasTargetTlsK3" (func $hasTargetTlsK3))

  ;; pure flow: gatePrefixK3
  (func $gatePrefixK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $lit_validateAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $lit_sanitizeAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $lit_checkAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $lit_verifyAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $lit_parseAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $lit_decodeAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gatePrefixK3" (func $gatePrefixK3))

  ;; pure flow: gateDotContainsK3
  (func $gateDotContainsK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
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
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (i32.const 0))
        (local.set $m (call $orBit (local.get $m) (call $gateDot0At (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $m (call $orBit (local.get $m) (call $gateDot1At (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $m (call $orBit (local.get $m) (call $gateDot2At (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $m (call $orBit (local.get $m) (call $gateDot3At (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $m (call $orBit (local.get $m) (call $gateDot4At (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $m (call $orBit (local.get $m) (call $gateDot5At (local.get $p0) (local.get $p1) (local.get $pos))))
        (local.set $anyHit (call $orBit (local.get $anyHit) (local.get $m)))
        (local.set $pos (call $fungi_checked_add_i32 (local.get $pos) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "gateDotContainsK3" (func $gateDotContainsK3))

  ;; pure flow: containsStagedNeedleK3
  (func $containsStagedNeedleK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $anyHit i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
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
    (local.set $pos (i32.const 0))
    (local.set $anyHit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $anyHit (call $orBit (local.get $anyHit) (call $nameMatchAt (local.get $p0) (local.get $p1) (local.get $pos) (local.get $p0))))
        (local.set $pos (call $fungi_checked_add_i32 (local.get $pos) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $anyHit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsStagedNeedleK3" (func $containsStagedNeedleK3))

  ;; pure flow: startsWithStagedNeedleK3
  (func $startsWithStagedNeedleK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $nameMatchAt (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "startsWithStagedNeedleK3" (func $startsWithStagedNeedleK3))

  ;; pure flow: equalsStagedNeedleK3
  (func $equalsStagedNeedleK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $nameMatchAt (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "equalsStagedNeedleK3" (func $equalsStagedNeedleK3))

  ;; pure flow: endsWithStagedNeedleK3
  (func $endsWithStagedNeedleK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $nameMatchAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p0)) (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "endsWithStagedNeedleK3" (func $endsWithStagedNeedleK3))

)