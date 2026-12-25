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

  ;; pure flow: toLowerAscii
  (func $toLowerAscii (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 90))
      (then
        (return (local.get $p0))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 32))
  )
  (export "toLowerAscii" (func $toLowerAscii))

  ;; pure flow: isWordChar
  (func $isWordChar (param $p0 i32) (result i32)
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
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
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
  (export "isWordChar" (func $isWordChar))

  ;; pure flow: eqInt
  (func $eqInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqInt" (func $eqInt))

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

  ;; pure flow: andBit
  (func $andBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "andBit" (func $andBit))

  ;; pure flow: orBit
  (func $orBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 1))))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "orBit" (func $orBit))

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

  ;; pure flow: addSmall
  (func $addSmall (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const 1024))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const 1024))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "addSmall" (func $addSmall))

  ;; pure flow: subSmall
  (func $subSmall (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const 1024))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1))
  )
  (export "subSmall" (func $subSmall))

  ;; pure flow: stepWhile
  (func $stepWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 129))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 129))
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
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "stepWhile" (func $stepWhile))

  ;; pure flow: stepDownWhile
  (func $stepDownWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 128))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 128))
      (then
        (return (local.get $p1))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 1))
  )
  (export "stepDownWhile" (func $stepDownWhile))

  ;; pure flow: allWordChars
  (func $allWordChars (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $bad i32)
    (local $__while_fuel_0 i32)
    (local $w i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $bad (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $w (call $isWordChar (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $bad (call $orBit (local.get $bad) (call $notBit (local.get $w))))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p3) (local.get $w)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allWordChars" (func $allWordChars))

  ;; pure flow: findLastDot
  (func $findLastDot (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $last i32)
    (local $__while_fuel_0 i32)
    (local $isDot i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $last (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $isDot (call $eqInt (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (i32.const 46)))
        (local.set $last (call $keepUnless (local.get $last) (local.get $i) (local.get $isDot)))
        (local.set $i (call $addSmall (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $last)
  )
  (export "findLastDot" (func $findLastDot))

  ;; pure flow: matchExactSink0
  (func $matchExactSink0 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink0" (func $matchExactSink0))

  ;; pure flow: matchExactSink1
  (func $matchExactSink1 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink1" (func $matchExactSink1))

  ;; pure flow: matchExactSink2
  (func $matchExactSink2 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink2" (func $matchExactSink2))

  ;; pure flow: matchExactSink3
  (func $matchExactSink3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 13))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink3" (func $matchExactSink3))

  ;; pure flow: matchExactSink4
  (func $matchExactSink4 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink4" (func $matchExactSink4))

  ;; pure flow: matchExactSink5
  (func $matchExactSink5 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 18))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 17)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink5" (func $matchExactSink5))

  ;; pure flow: matchExactSink6
  (func $matchExactSink6 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink6" (func $matchExactSink6))

  ;; pure flow: matchExactSink7
  (func $matchExactSink7 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchExactSink7" (func $matchExactSink7))

  ;; pure flow: matchW_DB
  (func $matchW_DB (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 66))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_DB" (func $matchW_DB))

  ;; pure flow: matchW_database
  (func $matchW_database (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 115))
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
  (export "matchW_database" (func $matchW_database))

  ;; pure flow: matchW_Database
  (func $matchW_Database (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 115))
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
  (export "matchW_Database" (func $matchW_Database))

  ;; pure flow: matchW_insert
  (func $matchW_insert (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 114))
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
  (export "matchW_insert" (func $matchW_insert))

  ;; pure flow: matchW_update
  (func $matchW_update (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 116))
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
  (export "matchW_update" (func $matchW_update))

  ;; pure flow: matchW_delete
  (func $matchW_delete (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 116))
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
  (export "matchW_delete" (func $matchW_delete))

  ;; pure flow: matchW_write
  (func $matchW_write (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 119))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 116))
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
  (export "matchW_write" (func $matchW_write))

  ;; pure flow: matchW_query
  (func $matchW_query (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 113))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_query" (func $matchW_query))

  ;; pure flow: matchW_find
  (func $matchW_find (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 102))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_find" (func $matchW_find))

  ;; pure flow: matchW_select
  (func $matchW_select (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 99))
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
  (export "matchW_select" (func $matchW_select))

  ;; pure flow: matchW_http
  (func $matchW_http (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_http" (func $matchW_http))

  ;; pure flow: matchW_https
  (func $matchW_https (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_https" (func $matchW_https))

  ;; pure flow: matchW_post
  (func $matchW_post (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_post" (func $matchW_post))

  ;; pure flow: matchW_put
  (func $matchW_put (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 3))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_put" (func $matchW_put))

  ;; pure flow: matchW_patch
  (func $matchW_patch (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_patch" (func $matchW_patch))

  ;; pure flow: matchW_EmailService
  (func $matchW_EmailService (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 83))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_EmailService" (func $matchW_EmailService))

  ;; pure flow: matchW_send
  (func $matchW_send (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 4))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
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
  (export "matchW_send" (func $matchW_send))

  ;; pure flow: matchW_deliver
  (func $matchW_deliver (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 7))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_deliver" (func $matchW_deliver))

  ;; pure flow: matchW_Payment
  (func $matchW_Payment (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 7))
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
    (i32.const 1)
  )
  (export "matchW_Payment" (func $matchW_Payment))

  ;; pure flow: matchW_charge
  (func $matchW_charge (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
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
  (export "matchW_charge" (func $matchW_charge))

  ;; pure flow: matchW_process
  (func $matchW_process (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 7))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_process" (func $matchW_process))

  ;; pure flow: matchW_submit
  (func $matchW_submit (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 105))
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
  (export "matchW_submit" (func $matchW_submit))

  ;; pure flow: matchW_fs
  (func $matchW_fs (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_fs" (func $matchW_fs))

  ;; pure flow: matchW_File
  (func $matchW_File (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 70))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_File" (func $matchW_File))

  ;; pure flow: matchW_audit
  (func $matchW_audit (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 100))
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
    (i32.const 1)
  )
  (export "matchW_audit" (func $matchW_audit))

  ;; pure flow: matchW_log
  (func $matchW_log (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_log" (func $matchW_log))

  ;; pure flow: matchW_response_body
  (func $matchW_response_body (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 13))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 115))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_response_body" (func $matchW_response_body))

  ;; pure flow: matchW_database_write
  (func $matchW_database_write (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 115))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_database_write" (func $matchW_database_write))

  ;; pure flow: matchW_AuditLog_write
  (func $matchW_AuditLog_write (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0))) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 100))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 76))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchW_AuditLog_write" (func $matchW_AuditLog_write))

  ;; pure flow: matchCI_model
  (func $matchCI_model (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_model" (func $matchCI_model))

  ;; pure flow: matchCI_run
  (func $matchCI_run (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_run" (func $matchCI_run))

  ;; pure flow: matchCI_infer
  (func $matchCI_infer (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_infer" (func $matchCI_infer))

  ;; pure flow: matchCI_predict
  (func $matchCI_predict (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_predict" (func $matchCI_predict))

  ;; pure flow: matchCI_generate
  (func $matchCI_generate (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_generate" (func $matchCI_generate))

  ;; pure flow: matchCI_complete
  (func $matchCI_complete (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_complete" (func $matchCI_complete))

  ;; pure flow: matchCI_classify
  (func $matchCI_classify (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_classify" (func $matchCI_classify))

  ;; pure flow: matchCI_classifyWithKey
  (func $matchCI_classifyWithKey (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 15))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_classifyWithKey" (func $matchCI_classifyWithKey))

  ;; pure flow: matchCI_embed
  (func $matchCI_embed (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_embed" (func $matchCI_embed))

  ;; pure flow: matchCI_score
  (func $matchCI_score (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_score" (func $matchCI_score))

  ;; pure flow: matchCI_verify
  (func $matchCI_verify (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_verify" (func $matchCI_verify))

  ;; pure flow: matchCI_authorize
  (func $matchCI_authorize (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 122))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_authorize" (func $matchCI_authorize))

  ;; pure flow: matchCI_seal
  (func $matchCI_seal (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchCI_seal" (func $matchCI_seal))

  ;; pure flow: isDbMethod
  (func $isDbMethod (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $matchW_insert (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchW_delete (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchW_write (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchW_query (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchW_find (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p3) (i32.const 6)) (then (i32.eq (call $matchW_update (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $allWordChars (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3))) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p3) (i32.const 6)) (then (i32.eq (call $matchW_select (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $allWordChars (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3))) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDbMethod" (func $isDbMethod))

  ;; pure flow: isModelMethodCI
  (func $isModelMethodCI (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $matchCI_run (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_infer (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_predict (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_generate (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_complete (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_classify (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_classifyWithKey (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_embed (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchCI_score (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isModelMethodCI" (func $isModelMethodCI))

  ;; pure flow: classifyPatternSink
  (func $classifyPatternSink (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $mStart i32)
    (local $mLen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (i32.const 127))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $mStart (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (local.set $mLen (call $fungi_checked_sub_i32 (local.get $p1) (local.get $mStart)))
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p2) (i32.const 2)) (then (i32.eq (call $matchW_DB (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 2)) (i32.const 2)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $isDbMethod (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p2) (i32.const 8)) (then (i32.eq (call $matchW_database (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 8)) (i32.const 8)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $isDbMethod (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p2) (i32.const 8)) (then (i32.eq (call $matchW_Database (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 8)) (i32.const 8)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $isDbMethod (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (call $matchW_http (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2)) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (call $matchW_https (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2)) (i32.const 1)))) (then (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $matchW_post (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (call $matchW_put (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)))) (then (i32.const 1)) (else (i32.eq (call $matchW_patch (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)))) (then (i32.const 1)) (else (i32.eq (call $matchW_delete (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))))) (else (i32.const 0)))
      (then
        (return (i32.const 12))
      )
    )
    (if (if (result i32) (i32.eq (call $matchW_EmailService (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2)) (i32.const 1)) (then (if (result i32) (i32.eq (call $matchW_deliver (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)) (then (i32.const 1)) (else (if (result i32) (if (result i32) (i32.ge_s (local.get $mLen) (i32.const 4)) (then (i32.eq (call $matchW_send (local.get $p0) (local.get $p1) (local.get $mStart) (i32.const 4)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $allWordChars (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $mStart) (i32.const 4)) (local.get $p1)) (i32.const 1))) (else (i32.const 0)))))) (else (i32.const 0)))
      (then
        (return (i32.const 13))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ge_s (local.get $p2) (i32.const 8)) (then (i32.eq (call $matchW_Payment (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 7)) (i32.const 7)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $isWordChar (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 8)))) (i32.const 1))) (else (i32.const 0))) (then (if (result i32) (if (result i32) (i32.eq (call $matchW_charge (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (call $matchW_process (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)))) (then (i32.const 1)) (else (i32.eq (call $matchW_submit (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))))) (else (i32.const 0)))
      (then
        (return (i32.const 14))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p2) (i32.const 5)) (then (i32.eq (call $matchCI_model (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 5)) (i32.const 5)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $isModelMethodCI (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 15))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $matchW_fs (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2)) (i32.const 1)) (then (i32.ge_s (local.get $mLen) (i32.const 5))) (else (i32.const 0))) (then (i32.eq (call $matchW_write (local.get $p0) (local.get $p1) (local.get $mStart) (i32.const 5)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $allWordChars (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $mStart) (i32.const 5)) (local.get $p1)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 16))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $matchW_File (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2)) (i32.const 1)) (then (i32.ge_s (local.get $mLen) (i32.const 5))) (else (i32.const 0))) (then (i32.eq (call $matchW_write (local.get $p0) (local.get $p1) (local.get $mStart) (i32.const 5)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $allWordChars (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $mStart) (i32.const 5)) (local.get $p1)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 17))
      )
    )
    (if (if (result i32) (i32.eq (call $matchW_audit (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2)) (i32.const 1)) (then (if (result i32) (i32.eq (call $matchW_write (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (call $matchW_log (local.get $p0) (local.get $p1) (local.get $mStart) (local.get $mLen)) (i32.const 1))))) (else (i32.const 0)))
      (then
        (return (i32.const 18))
      )
    )
    (i32.const 0)
  )
  (export "classifyPatternSink" (func $classifyPatternSink))

  ;; pure flow: classifySinkRequirement
  (func $classifySinkRequirement (param $p0 i32) (param $p1 i32) (result i32)
    (local $dot i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $matchExactSink0 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $matchExactSink1 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $matchExactSink2 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $matchExactSink3 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $matchExactSink4 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $matchExactSink5 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (call $matchExactSink6 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (call $matchExactSink7 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (local.set $dot (call $findLastDot (local.get $p0) (local.get $p1)))
    (if (i32.le_s (local.get $dot) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $classifyPatternSink (local.get $p0) (local.get $p1) (local.get $dot))
  )
  (export "classifySinkRequirement" (func $classifySinkRequirement))

  ;; pure flow: classifyPassportGateStage
  (func $classifyPassportGateStage (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p1) (i32.const 6)) (then (i32.eq (call $matchCI_verify (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 6)) (i32.const 1))) (else (i32.const 0))) (then (if (result i32) (i32.eq (local.get $p1) (i32.const 6)) (then (i32.const 1)) (else (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 46))))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p1) (i32.const 9)) (then (i32.eq (call $matchCI_authorize (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 9)) (i32.const 1))) (else (i32.const 0))) (then (if (result i32) (i32.eq (local.get $p1) (i32.const 9)) (then (i32.const 1)) (else (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 46))))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p1) (i32.const 4)) (then (i32.eq (call $matchCI_seal (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 4)) (i32.const 1))) (else (i32.const 0))) (then (if (result i32) (i32.eq (local.get $p1) (i32.const 4)) (then (i32.const 1)) (else (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 46))))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "classifyPassportGateStage" (func $classifyPassportGateStage))

  ;; pure flow: requiredPassportStage
  (func $requiredPassportStage (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 128))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $matchW_response_body (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $matchW_database_write (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $matchW_AuditLog_write (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "requiredPassportStage" (func $requiredPassportStage))

  ;; pure flow: passportTransitionK3
  (func $passportTransitionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $expected i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $expected (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
    (if (i32.eq (local.get $p1) (local.get $expected))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "passportTransitionK3" (func $passportTransitionK3))

  ;; pure flow: passportSinkCheckK3
  (func $passportSinkCheckK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "passportSinkCheckK3" (func $passportSinkCheckK3))

  ;; pure flow: hasFlagBit
  (func $hasFlagBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.rem_s (local.get $p0) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 2)) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 4)) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 8)) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 16)) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 32)) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 64)) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (return (i32.rem_s (i32.div_s (local.get $p0) (i32.const 128)) (i32.const 2)))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "hasFlagBit" (func $hasFlagBit))

  ;; pure flow: bitWeight
  (func $bitWeight (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 8))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 16))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 32))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 64))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 128))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "bitWeight" (func $bitWeight))

  ;; pure flow: mergeValueStateFlags
  (func $mergeValueStateFlags (param $p0 i32) (param $p1 i32) (result i32)
    (local $w0 i32)
    (local $w1 i32)
    (local $w2 i32)
    (local $w3 i32)
    (local $w4 i32)
    (local $w5 i32)
    (local $w6 i32)
    (local $w7 i32)
    (local $s01 i32)
    (local $s23 i32)
    (local $s45 i32)
    (local $s67 i32)
    (local $lo i32)
    (local $hi i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $w0 (call $bitWeight (i32.const 0) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 0)) (call $hasFlagBit (local.get $p1) (i32.const 0)))))
    (local.set $w1 (call $bitWeight (i32.const 1) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 1)) (call $hasFlagBit (local.get $p1) (i32.const 1)))))
    (local.set $w2 (call $bitWeight (i32.const 2) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 2)) (call $hasFlagBit (local.get $p1) (i32.const 2)))))
    (local.set $w3 (call $bitWeight (i32.const 3) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 3)) (call $hasFlagBit (local.get $p1) (i32.const 3)))))
    (local.set $w4 (call $bitWeight (i32.const 4) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 4)) (call $hasFlagBit (local.get $p1) (i32.const 4)))))
    (local.set $w5 (call $bitWeight (i32.const 5) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 5)) (call $hasFlagBit (local.get $p1) (i32.const 5)))))
    (local.set $w6 (call $bitWeight (i32.const 6) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 6)) (call $hasFlagBit (local.get $p1) (i32.const 6)))))
    (local.set $w7 (call $bitWeight (i32.const 7) (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 7)) (call $hasFlagBit (local.get $p1) (i32.const 7)))))
    (local.set $s01 (call $addSmall (local.get $w0) (local.get $w1)))
    (local.set $s23 (call $addSmall (local.get $w2) (local.get $w3)))
    (local.set $s45 (call $addSmall (local.get $w4) (local.get $w5)))
    (local.set $s67 (call $addSmall (local.get $w6) (local.get $w7)))
    (local.set $lo (call $addSmall (local.get $s01) (local.get $s23)))
    (local.set $hi (call $addSmall (local.get $s45) (local.get $s67)))
    (call $addSmall (local.get $lo) (local.get $hi))
  )
  (export "mergeValueStateFlags" (func $mergeValueStateFlags))

  ;; pure flow: isUnsafeUngatedK3
  (func $isUnsafeUngatedK3 (param $p0 i32) (result i32)
    (local $isUnsafe i32)
    (local $isGated i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $isUnsafe (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 0)) (call $hasFlagBit (local.get $p0) (i32.const 3))))
    (local.set $isGated (call $orBit (call $hasFlagBit (local.get $p0) (i32.const 1)) (call $hasFlagBit (local.get $p0) (i32.const 2))))
    (if (if (result i32) (i32.eq (local.get $isUnsafe) (i32.const 1)) (then (i32.eq (local.get $isGated) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isUnsafeUngatedK3" (func $isUnsafeUngatedK3))

  ;; pure flow: satisfiesSinkStateK3
  (func $satisfiesSinkStateK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $isSafe i32)
    (local $isValidated i32)
    (local $isProtected i32)
    (local $isRedacted i32)
    (local $isSecret i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $isUnsafeUngatedK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $isSafe (call $hasFlagBit (local.get $p0) (i32.const 1)))
    (local.set $isValidated (call $hasFlagBit (local.get $p0) (i32.const 2)))
    (local.set $isProtected (call $hasFlagBit (local.get $p0) (i32.const 4)))
    (local.set $isRedacted (call $hasFlagBit (local.get $p0) (i32.const 5)))
    (local.set $isSecret (call $hasFlagBit (local.get $p0) (i32.const 6)))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (if (result i32) (i32.eq (local.get $isSafe) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $isValidated) (i32.const 1))))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.eq (local.get $isValidated) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (if (i32.eq (local.get $isSecret) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (if (result i32) (i32.eq (local.get $isProtected) (i32.const 1)) (then (i32.eq (local.get $isRedacted) (i32.const 0))) (else (i32.const 0)))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (if (i32.eq (local.get $isSecret) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (if (result i32) (i32.eq (local.get $isProtected) (i32.const 1)) (then (i32.eq (local.get $isRedacted) (i32.const 0))) (else (i32.const 0)))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "satisfiesSinkStateK3" (func $satisfiesSinkStateK3))

  ;; pure flow: affineSecretLeaseVerdictK3
  (func $affineSecretLeaseVerdictK3 (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const -1)
  )
  (export "affineSecretLeaseVerdictK3" (func $affineSecretLeaseVerdictK3))

  ;; pure flow: declassifierShadowVerdictK3
  (func $declassifierShadowVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "declassifierShadowVerdictK3" (func $declassifierShadowVerdictK3))

)