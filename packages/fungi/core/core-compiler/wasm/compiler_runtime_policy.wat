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
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1))
  )
  (export "subSmall" (func $subSmall))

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
    (if (i32.gt_s (local.get $p1) (i32.const 512))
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

  ;; pure flow: lowerAt
  (func $lowerAt (param $p0 i32) (param $p1 i32) (result i32)
    (local $cu i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $cu (call $unitAt (i32.const 0) (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $cu) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $toLowerAscii (local.get $cu))
  )
  (export "lowerAt" (func $lowerAt))

  ;; pure flow: isAsciiWs
  (func $isAsciiWs (param $p0 i32) (result i32)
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
  (export "isAsciiWs" (func $isAsciiWs))

  ;; pure flow: isAsciiDigit
  (func $isAsciiDigit (param $p0 i32) (result i32)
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
  (export "isAsciiDigit" (func $isAsciiDigit))

  ;; pure flow: skipWs
  (func $skipWs (param $p0 i32) (param $p1 i32) (result i32)
    (local $idx i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $idx (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $idx) (local.get $p0)) (then (i32.eq (call $isAsciiWs (call $unitAt (i32.const 0) (local.get $p0) (local.get $idx))) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $idx (call $addSmall (local.get $idx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $idx)
  )
  (export "skipWs" (func $skipWs))

  ;; pure flow: skipReqWs
  (func $skipReqWs (param $p0 i32) (param $p1 i32) (result i32)
    (local $nextPos i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nextPos (call $skipWs (local.get $p0) (local.get $p1)))
    (if (i32.le_s (local.get $nextPos) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $nextPos)
  )
  (export "skipReqWs" (func $skipReqWs))

  ;; pure flow: skipDigits
  (func $skipDigits (param $p0 i32) (param $p1 i32) (result i32)
    (local $idx i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $idx (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $idx) (local.get $p0)) (then (i32.eq (call $isAsciiDigit (call $unitAt (i32.const 0) (local.get $p0) (local.get $idx))) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $idx (call $addSmall (local.get $idx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.le_s (local.get $idx) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $idx)
  )
  (export "skipDigits" (func $skipDigits))

  ;; pure flow: skipDecimal
  (func $skipDecimal (param $p0 i32) (param $p1 i32) (result i32)
    (local $afterInt i32)
    (local $afterFrac i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $afterInt (call $skipDigits (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $afterInt) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $afterInt) (local.get $p0)) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (local.get $afterInt)) (i32.const 46))) (else (i32.const 0)))
      (then
        (local.set $afterFrac (call $skipDigits (local.get $p0) (call $addSmall (local.get $afterInt) (i32.const 1))))
        (if (i32.lt_s (local.get $afterFrac) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (local.get $afterFrac))
      )
    )
    (local.get $afterInt)
  )
  (export "skipDecimal" (func $skipDecimal))

  ;; pure flow: eqCI2At
  (func $eqCI2At (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 510))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addSmall (local.get $p1) (i32.const 2)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 1))) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqCI2At" (func $eqCI2At))

  ;; pure flow: eqCI3At
  (func $eqCI3At (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 509))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addSmall (local.get $p1) (i32.const 3)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 1))) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 2))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqCI3At" (func $eqCI3At))

  ;; pure flow: eqCI4At
  (func $eqCI4At (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 508))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addSmall (local.get $p1) (i32.const 4)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 1))) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 2))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 3))) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqCI4At" (func $eqCI4At))

  ;; pure flow: eqCI5At
  (func $eqCI5At (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 507))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addSmall (local.get $p1) (i32.const 5)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 1))) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 2))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 3))) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 4))) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqCI5At" (func $eqCI5At))

  ;; pure flow: eqCI6At
  (func $eqCI6At (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 506))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addSmall (local.get $p1) (i32.const 6)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 1))) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 2))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 3))) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 4))) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 5))) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqCI6At" (func $eqCI6At))

  ;; pure flow: eqCI7At
  (func $eqCI7At (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 505))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addSmall (local.get $p1) (i32.const 7)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (local.get $p1)) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 1))) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 2))) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 3))) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 4))) (local.get $p6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 5))) (local.get $p7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAt (local.get $p0) (call $addSmall (local.get $p1) (i32.const 6))) (local.get $p8))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqCI7At" (func $eqCI7At))

  ;; pure flow: matchByteUnitAtEnd
  (func $matchByteUnitAtEnd (param $p0 i32) (param $p1 i32) (result i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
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
        (return (i32.const 0))
      )
    )
    (local.set $rem (call $subSmall (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $rem) (i32.const 2))
      (then
        (if (i32.eq (call $eqCI2At (local.get $p0) (local.get $p1) (i32.const 107) (i32.const 98)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eqCI2At (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 98)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eqCI2At (local.get $p0) (local.get $p1) (i32.const 103) (i32.const 98)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 4))
      (then
        (return (call $eqCI4At (local.get $p0) (local.get $p1) (i32.const 98) (i32.const 121) (i32.const 116) (i32.const 101)))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 5))
      (then
        (return (call $eqCI5At (local.get $p0) (local.get $p1) (i32.const 98) (i32.const 121) (i32.const 116) (i32.const 101) (i32.const 115)))
      )
    )
    (i32.const 0)
  )
  (export "matchByteUnitAtEnd" (func $matchByteUnitAtEnd))

  ;; pure flow: matchRatePeriodAt
  (func $matchRatePeriodAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqCI7At (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 101) (i32.const 99) (i32.const 111) (i32.const 110) (i32.const 100) (i32.const 115)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 7)))
      )
    )
    (if (i32.eq (call $eqCI6At (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 101) (i32.const 99) (i32.const 111) (i32.const 110) (i32.const 100)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 6)))
      )
    )
    (if (i32.eq (call $eqCI3At (local.get $p0) (local.get $p1) (i32.const 115) (i32.const 101) (i32.const 99)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 3)))
      )
    )
    (if (i32.eq (call $eqCI7At (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 105) (i32.const 110) (i32.const 117) (i32.const 116) (i32.const 101) (i32.const 115)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 7)))
      )
    )
    (if (i32.eq (call $eqCI6At (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 105) (i32.const 110) (i32.const 117) (i32.const 116) (i32.const 101)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 6)))
      )
    )
    (if (i32.eq (call $eqCI3At (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 105) (i32.const 110)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 3)))
      )
    )
    (if (i32.eq (call $eqCI5At (local.get $p0) (local.get $p1) (i32.const 104) (i32.const 111) (i32.const 117) (i32.const 114) (i32.const 115)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 5)))
      )
    )
    (if (i32.eq (call $eqCI4At (local.get $p0) (local.get $p1) (i32.const 104) (i32.const 111) (i32.const 117) (i32.const 114)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 4)))
      )
    )
    (if (i32.eq (call $eqCI2At (local.get $p0) (local.get $p1) (i32.const 104) (i32.const 114)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 2)))
      )
    )
    (if (i32.eq (call $eqCI4At (local.get $p0) (local.get $p1) (i32.const 100) (i32.const 97) (i32.const 121) (i32.const 115)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 4)))
      )
    )
    (if (i32.eq (call $eqCI3At (local.get $p0) (local.get $p1) (i32.const 100) (i32.const 97) (i32.const 121)) (i32.const 1))
      (then
        (return (call $addSmall (local.get $p1) (i32.const 3)))
      )
    )
    (i32.const -1)
  )
  (export "matchRatePeriodAt" (func $matchRatePeriodAt))

  ;; pure flow: matchLimitMaxRequestSize
  (func $matchLimitMaxRequestSize (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $w2 i32)
    (local $afterNum i32)
    (local $unitPos i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI7At (local.get $p0) (local.get $p1) (i32.const 114) (i32.const 101) (i32.const 113) (i32.const 117) (i32.const 101) (i32.const 115) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 7))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI4At (local.get $p0) (local.get $w1) (i32.const 115) (i32.const 105) (i32.const 122) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w2 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $w1) (i32.const 4))))
    (if (i32.lt_s (local.get $w2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDecimal (local.get $p0) (local.get $w2)))
    (if (i32.lt_s (local.get $afterNum) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $unitPos (call $skipWs (local.get $p0) (local.get $afterNum)))
    (call $matchByteUnitAtEnd (local.get $p0) (local.get $unitPos))
  )
  (export "matchLimitMaxRequestSize" (func $matchLimitMaxRequestSize))

  ;; pure flow: matchLimitMaxBatchSize
  (func $matchLimitMaxBatchSize (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $w2 i32)
    (local $afterNum i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI5At (local.get $p0) (local.get $p1) (i32.const 98) (i32.const 97) (i32.const 116) (i32.const 99) (i32.const 104)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 5))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI4At (local.get $p0) (local.get $w1) (i32.const 115) (i32.const 105) (i32.const 122) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w2 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $w1) (i32.const 4))))
    (if (i32.lt_s (local.get $w2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDigits (local.get $p0) (local.get $w2)))
    (if (i32.eq (local.get $afterNum) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitMaxBatchSize" (func $matchLimitMaxBatchSize))

  ;; pure flow: matchLimitMaxMemory
  (func $matchLimitMaxMemory (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $afterNum i32)
    (local $unitPos i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI6At (local.get $p0) (local.get $p1) (i32.const 109) (i32.const 101) (i32.const 109) (i32.const 111) (i32.const 114) (i32.const 121)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 6))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDecimal (local.get $p0) (local.get $w1)))
    (if (i32.lt_s (local.get $afterNum) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $unitPos (call $skipWs (local.get $p0) (local.get $afterNum)))
    (call $matchByteUnitAtEnd (local.get $p0) (local.get $unitPos))
  )
  (export "matchLimitMaxMemory" (func $matchLimitMaxMemory))

  ;; pure flow: matchLimitMaxPrompt
  (func $matchLimitMaxPrompt (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $afterNum i32)
    (local $tailPos i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI6At (local.get $p0) (local.get $p1) (i32.const 112) (i32.const 114) (i32.const 111) (i32.const 109) (i32.const 112) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 6))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDigits (local.get $p0) (local.get $w1)))
    (if (i32.lt_s (local.get $afterNum) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $tailPos (call $skipWs (local.get $p0) (local.get $afterNum)))
    (if (i32.eq (local.get $tailPos) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $rem (call $subSmall (local.get $p0) (local.get $tailPos)))
    (if (i32.eq (local.get $rem) (i32.const 4))
      (then
        (return (call $eqCI4At (local.get $p0) (local.get $tailPos) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114)))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 5))
      (then
        (return (call $eqCI5At (local.get $p0) (local.get $tailPos) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114) (i32.const 115)))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitMaxPrompt" (func $matchLimitMaxPrompt))

  ;; pure flow: matchLimitMaxResults
  (func $matchLimitMaxResults (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $afterNum i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI7At (local.get $p0) (local.get $p1) (i32.const 114) (i32.const 101) (i32.const 115) (i32.const 117) (i32.const 108) (i32.const 116) (i32.const 115)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 7))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDigits (local.get $p0) (local.get $w1)))
    (if (i32.eq (local.get $afterNum) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitMaxResults" (func $matchLimitMaxResults))

  ;; pure flow: matchLimitMaxQueryLength
  (func $matchLimitMaxQueryLength (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $w2 i32)
    (local $afterNum i32)
    (local $tailPos i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI5At (local.get $p0) (local.get $p1) (i32.const 113) (i32.const 117) (i32.const 101) (i32.const 114) (i32.const 121)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 5))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI6At (local.get $p0) (local.get $w1) (i32.const 108) (i32.const 101) (i32.const 110) (i32.const 103) (i32.const 116) (i32.const 104)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w2 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $w1) (i32.const 6))))
    (if (i32.lt_s (local.get $w2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDigits (local.get $p0) (local.get $w2)))
    (if (i32.lt_s (local.get $afterNum) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $tailPos (call $skipWs (local.get $p0) (local.get $afterNum)))
    (if (i32.eq (local.get $tailPos) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $rem (call $subSmall (local.get $p0) (local.get $tailPos)))
    (if (i32.eq (local.get $rem) (i32.const 4))
      (then
        (return (call $eqCI4At (local.get $p0) (local.get $tailPos) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114)))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 5))
      (then
        (return (call $eqCI5At (local.get $p0) (local.get $tailPos) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114) (i32.const 115)))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 9))
      (then
        (if (if (result i32) (i32.eq (call $eqCI5At (local.get $p0) (local.get $tailPos) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114) (i32.const 97)) (i32.const 1)) (then (i32.eq (call $eqCI4At (local.get $p0) (call $addSmall (local.get $tailPos) (i32.const 5)) (i32.const 99) (i32.const 116) (i32.const 101) (i32.const 114)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 10))
      (then
        (if (if (result i32) (i32.eq (call $eqCI5At (local.get $p0) (local.get $tailPos) (i32.const 99) (i32.const 104) (i32.const 97) (i32.const 114) (i32.const 97)) (i32.const 1)) (then (i32.eq (call $eqCI5At (local.get $p0) (call $addSmall (local.get $tailPos) (i32.const 5)) (i32.const 99) (i32.const 116) (i32.const 101) (i32.const 114) (i32.const 115)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitMaxQueryLength" (func $matchLimitMaxQueryLength))

  ;; pure flow: matchLimitMaxAmount
  (func $matchLimitMaxAmount (param $p0 i32) (param $p1 i32) (result i32)
    (local $w1 i32)
    (local $afterNum i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $eqCI6At (local.get $p0) (local.get $p1) (i32.const 97) (i32.const 109) (i32.const 111) (i32.const 117) (i32.const 110) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $p1) (i32.const 6))))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDecimal (local.get $p0) (local.get $w1)))
    (if (i32.eq (local.get $afterNum) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitMaxAmount" (func $matchLimitMaxAmount))

  ;; pure flow: matchLimitConcurrent
  (func $matchLimitConcurrent (param $p0 i32) (result i32)
    (local $sep i32)
    (local $w1 i32)
    (local $afterNum i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 18))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI5At (local.get $p0) (i32.const 0) (i32.const 99) (i32.const 111) (i32.const 110) (i32.const 99) (i32.const 117)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI5At (local.get $p0) (i32.const 5) (i32.const 114) (i32.const 114) (i32.const 101) (i32.const 110) (i32.const 116)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $sep (call $unitAt (i32.const 0) (local.get $p0) (i32.const 10)))
    (if (if (result i32) (i32.ne (local.get $sep) (i32.const 95)) (then (i32.ne (call $isAsciiWs (local.get $sep)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI5At (local.get $p0) (i32.const 11) (i32.const 116) (i32.const 97) (i32.const 115) (i32.const 107) (i32.const 115)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (i32.const 16)))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDigits (local.get $p0) (local.get $w1)))
    (if (i32.eq (local.get $afterNum) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitConcurrent" (func $matchLimitConcurrent))

  ;; pure flow: matchLimitRate
  (func $matchLimitRate (param $p0 i32) (result i32)
    (local $w1 i32)
    (local $afterNum i32)
    (local $w2 i32)
    (local $w3 i32)
    (local $afterPeriod i32)
    (local $w4 i32)
    (local $w5 i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 114) (i32.const 97) (i32.const 116) (i32.const 101)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w1 (call $skipReqWs (local.get $p0) (i32.const 4)))
    (if (i32.lt_s (local.get $w1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterNum (call $skipDigits (local.get $p0) (local.get $w1)))
    (if (i32.lt_s (local.get $afterNum) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w2 (call $skipReqWs (local.get $p0) (local.get $afterNum)))
    (if (i32.lt_s (local.get $w2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI3At (local.get $p0) (local.get $w2) (i32.const 112) (i32.const 101) (i32.const 114)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w3 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $w2) (i32.const 3))))
    (if (i32.lt_s (local.get $w3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterPeriod (call $matchRatePeriodAt (local.get $p0) (local.get $w3)))
    (if (i32.lt_s (local.get $afterPeriod) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $afterPeriod) (local.get $p0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $w4 (call $skipReqWs (local.get $p0) (local.get $afterPeriod)))
    (if (i32.lt_s (local.get $w4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $eqCI3At (local.get $p0) (local.get $w4) (i32.const 112) (i32.const 101) (i32.const 114)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $w5 (call $skipReqWs (local.get $p0) (call $addSmall (local.get $w4) (i32.const 3))))
    (if (i32.lt_s (local.get $w5) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $rem (call $subSmall (local.get $p0) (local.get $w5)))
    (if (i32.eq (local.get $rem) (i32.const 2))
      (then
        (return (call $eqCI2At (local.get $p0) (local.get $w5) (i32.const 105) (i32.const 112)))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 5))
      (then
        (return (call $eqCI5At (local.get $p0) (local.get $w5) (i32.const 97) (i32.const 99) (i32.const 116) (i32.const 111) (i32.const 114)))
      )
    )
    (if (i32.eq (local.get $rem) (i32.const 6))
      (then
        (return (call $eqCI6At (local.get $p0) (local.get $w5) (i32.const 103) (i32.const 108) (i32.const 111) (i32.const 98) (i32.const 97) (i32.const 108)))
      )
    )
    (i32.const 0)
  )
  (export "matchLimitRate" (func $matchLimitRate))

  ;; pure flow: isLimitDeclRecognizedK3
  (func $isLimitDeclRecognizedK3 (param $p0 i32) (result i32)
    (local $afterMaxWs i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqCI3At (local.get $p0) (i32.const 0) (i32.const 109) (i32.const 97) (i32.const 120)) (i32.const 1))
      (then
        (local.set $afterMaxWs (call $skipReqWs (local.get $p0) (i32.const 3)))
        (if (i32.lt_s (local.get $afterMaxWs) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (call $matchLimitMaxRequestSize (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $matchLimitMaxBatchSize (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (call $matchLimitMaxMemory (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (call $matchLimitMaxPrompt (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (if (i32.eq (call $matchLimitMaxResults (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (if (i32.eq (call $matchLimitMaxQueryLength (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 6))
          )
        )
        (if (i32.eq (call $matchLimitMaxAmount (local.get $p0) (local.get $afterMaxWs)) (i32.const 1))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $matchLimitConcurrent (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (call $matchLimitRate (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 0)
  )
  (export "isLimitDeclRecognizedK3" (func $isLimitDeclRecognizedK3))

  ;; pure flow: limitUnitMultiplier
  (func $limitUnitMultiplier (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1024))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1048576))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1073741824))
      )
    )
    (i32.const 0)
  )
  (export "limitUnitMultiplier" (func $limitUnitMultiplier))

  ;; pure flow: ratePeriodMs
  (func $ratePeriodMs (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1000))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 60000))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 3600000))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 86400000))
      )
    )
    (i32.const 1000)
  )
  (export "ratePeriodMs" (func $ratePeriodMs))

  ;; pure flow: rateScopeCode
  (func $rateScopeCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 2)) (then (i32.eq (call $eqCI2At (local.get $p0) (i32.const 0) (i32.const 105) (i32.const 112)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 6)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 0) (i32.const 103) (i32.const 108) (i32.const 111) (i32.const 98) (i32.const 97) (i32.const 108)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 1)
  )
  (export "rateScopeCode" (func $rateScopeCode))

  ;; pure flow: checkLimitThresholdK3
  (func $checkLimitThresholdK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "checkLimitThresholdK3" (func $checkLimitThresholdK3))

  ;; pure flow: maxRetryAttemptsConst
  (func $maxRetryAttemptsConst (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 8)
  )
  (export "maxRetryAttemptsConst" (func $maxRetryAttemptsConst))

  ;; pure flow: maxRetryDelayMsConst
  (func $maxRetryDelayMsConst (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 30000)
  )
  (export "maxRetryDelayMsConst" (func $maxRetryDelayMsConst))

  ;; pure flow: retryStrategyCode
  (func $retryStrategyCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 4)) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 110) (i32.const 111) (i32.const 110) (i32.const 101)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 6)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 0) (i32.const 108) (i32.const 105) (i32.const 110) (i32.const 101) (i32.const 97) (i32.const 114)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 19))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (call $eqCI6At (local.get $p0) (i32.const 0) (i32.const 101) (i32.const 120) (i32.const 112) (i32.const 111) (i32.const 110) (i32.const 101)) (i32.const 1)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 6) (i32.const 110) (i32.const 116) (i32.const 105) (i32.const 97) (i32.const 108) (i32.const 95)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI7At (local.get $p0) (i32.const 12) (i32.const 98) (i32.const 97) (i32.const 99) (i32.const 107) (i32.const 111) (i32.const 102) (i32.const 102)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "retryStrategyCode" (func $retryStrategyCode))

  ;; pure flow: retryAttemptsValidK3
  (func $retryAttemptsValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "retryAttemptsValidK3" (func $retryAttemptsValidK3))

  ;; pure flow: retryDelayValidK3
  (func $retryDelayValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 30000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "retryDelayValidK3" (func $retryDelayValidK3))

  ;; pure flow: clampRetryAttempts
  (func $clampRetryAttempts (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 8))
      )
    )
    (local.get $p0)
  )
  (export "clampRetryAttempts" (func $clampRetryAttempts))

  ;; pure flow: doubleCapped30k
  (func $doubleCapped30k (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 15000))
      (then
        (return (i32.const 30000))
      )
    )
    (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2))
  )
  (export "doubleCapped30k" (func $doubleCapped30k))

  ;; pure flow: clampAttemptCap16
  (func $clampAttemptCap16 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 16))
      )
    )
    (local.get $p0)
  )
  (export "clampAttemptCap16" (func $clampAttemptCap16))

  ;; pure flow: computeRetryDelayMs
  (func $computeRetryDelayMs (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $cur i32)
    (local $step i32)
    (local $cap i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 30000))
      (then
        (return (i32.const 30000))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 3))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $cur (local.get $p1))
    (local.set $step (i32.const 1))
    (local.set $cap (call $clampAttemptCap16 (local.get $p2)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $step) (local.get $cap)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cur (call $doubleCapped30k (local.get $cur)))
        (local.set $step (call $addSmall (local.get $step) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.gt_s (local.get $cur) (i32.const 30000))
      (then
        (return (i32.const 30000))
      )
    )
    (local.get $cur)
  )
  (export "computeRetryDelayMs" (func $computeRetryDelayMs))

  ;; pure flow: timeoutUnitMs
  (func $timeoutUnitMs (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1000))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 60000))
      )
    )
    (i32.const 0)
  )
  (export "timeoutUnitMs" (func $timeoutUnitMs))

  ;; pure flow: deadlineVerdictK3
  (func $deadlineVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "deadlineVerdictK3" (func $deadlineVerdictK3))

  ;; pure flow: runtimeModeCode
  (func $runtimeModeCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 3)) (then (i32.eq (call $eqCI3At (local.get $p0) (i32.const 0) (i32.const 100) (i32.const 101) (i32.const 118)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (if (if (result i32) (i32.eq (call $eqCI5At (local.get $p0) (i32.const 0) (i32.const 99) (i32.const 104) (i32.const 101) (i32.const 99) (i32.const 107)) (i32.const 1)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 5) (i32.const 45) (i32.const 111) (i32.const 110) (i32.const 108) (i32.const 121)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (if (if (result i32) (i32.eq (call $eqCI5At (local.get $p0) (i32.const 0) (i32.const 112) (i32.const 114) (i32.const 111) (i32.const 100) (i32.const 117)) (i32.const 1)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 5) (i32.const 99) (i32.const 116) (i32.const 105) (i32.const 111) (i32.const 110)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (if (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 100) (i32.const 101) (i32.const 116) (i32.const 101) (i32.const 114) (i32.const 109) (i32.const 105)) (i32.const 1)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 7) (i32.const 110) (i32.const 105) (i32.const 115) (i32.const 116) (i32.const 105) (i32.const 99)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "runtimeModeCode" (func $runtimeModeCode))

  ;; pure flow: runtimeModeValidK3
  (func $runtimeModeValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "runtimeModeValidK3" (func $runtimeModeValidK3))

  ;; pure flow: verifyRuntimeManifestK3
  (func $verifyRuntimeManifestK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.ne (i32.rem_s (local.get $p1) (i32.const 2)) (i32.const 0)) (then (i32.le_s (local.get $p3) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "verifyRuntimeManifestK3" (func $verifyRuntimeManifestK3))

  ;; pure flow: governedMemoryAccessK3
  (func $governedMemoryAccessK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "governedMemoryAccessK3" (func $governedMemoryAccessK3))

  ;; pure flow: capabilityDenyReasonCode
  (func $capabilityDenyReasonCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.ne (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 0)
  )
  (export "capabilityDenyReasonCode" (func $capabilityDenyReasonCode))

  ;; pure flow: capabilityGateK3
  (func $capabilityGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $capabilityDenyReasonCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)))
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "capabilityGateK3" (func $capabilityGateK3))

  ;; pure flow: callCounterGateK3
  (func $callCounterGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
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
  (export "callCounterGateK3" (func $callCounterGateK3))

  ;; pure flow: isPrivateHostPrefixK3
  (func $isPrivateHostPrefixK3 (param $p0 i32) (result i32)
    (local $d1 i32)
    (local $d2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 9)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 0) (i32.const 108) (i32.const 111) (i32.const 99) (i32.const 97) (i32.const 108)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 5) (i32.const 104) (i32.const 111) (i32.const 115) (i32.const 116)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqCI3At (local.get $p0) (i32.const 0) (i32.const 49) (i32.const 48) (i32.const 46)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 49) (i32.const 50) (i32.const 55) (i32.const 46)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 49) (i32.const 57) (i32.const 50) (i32.const 46)) (i32.const 1)) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 4) (i32.const 49) (i32.const 54) (i32.const 56) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 49) (i32.const 54) (i32.const 57) (i32.const 46)) (i32.const 1)) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 4) (i32.const 50) (i32.const 53) (i32.const 52) (i32.const 46)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ge_s (local.get $p0) (i32.const 7)) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 49) (i32.const 55) (i32.const 50) (i32.const 46)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 46))) (else (i32.const 0)))
      (then
        (local.set $d1 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)))
        (local.set $d2 (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)))
        (if (if (result i32) (if (result i32) (i32.eq (local.get $d1) (i32.const 49)) (then (i32.ge_s (local.get $d2) (i32.const 54))) (else (i32.const 0))) (then (i32.le_s (local.get $d2) (i32.const 57))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (if (if (result i32) (if (result i32) (i32.eq (local.get $d1) (i32.const 50)) (then (i32.ge_s (local.get $d2) (i32.const 48))) (else (i32.const 0))) (then (i32.le_s (local.get $d2) (i32.const 57))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (if (if (result i32) (i32.eq (local.get $d1) (i32.const 51)) (then (if (result i32) (i32.eq (local.get $d2) (i32.const 48)) (then (i32.const 1)) (else (i32.eq (local.get $d2) (i32.const 49))))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqCI3At (local.get $p0) (i32.const 0) (i32.const 58) (i32.const 58) (i32.const 49)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqCI2At (local.get $p0) (i32.const 0) (i32.const 102) (i32.const 99)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqCI2At (local.get $p0) (i32.const 0) (i32.const 102) (i32.const 100)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPrivateHostPrefixK3" (func $isPrivateHostPrefixK3))

  ;; pure flow: networkHostPolicyK3
  (func $networkHostPolicyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "networkHostPolicyK3" (func $networkHostPolicyK3))

  ;; pure flow: rootCapabilityDomainCode
  (func $rootCapabilityDomainCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 5)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 0) (i32.const 98) (i32.const 117) (i32.const 105) (i32.const 108) (i32.const 100)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 7)) (then (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 114) (i32.const 117) (i32.const 110) (i32.const 116) (i32.const 105) (i32.const 109) (i32.const 101)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 5))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 8)) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 99) (i32.const 111) (i32.const 109) (i32.const 112)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 4) (i32.const 105) (i32.const 108) (i32.const 101) (i32.const 114)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 9)) (then (i32.eq (call $eqCI4At (local.get $p0) (i32.const 0) (i32.const 98) (i32.const 111) (i32.const 111) (i32.const 116)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 4) (i32.const 115) (i32.const 116) (i32.const 114) (i32.const 97) (i32.const 112)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 12)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 0) (i32.const 117) (i32.const 115) (i32.const 101) (i32.const 114) (i32.const 95)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI7At (local.get $p0) (i32.const 5) (i32.const 112) (i32.const 114) (i32.const 111) (i32.const 103) (i32.const 114) (i32.const 97) (i32.const 109)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "rootCapabilityDomainCode" (func $rootCapabilityDomainCode))

  ;; pure flow: compilerMinCapabilityCode
  (func $compilerMinCapabilityCode (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (if (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 115) (i32.const 116) (i32.const 111) (i32.const 114) (i32.const 97) (i32.const 103) (i32.const 101)) (i32.const 1)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 7) (i32.const 46) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (if (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 112) (i32.const 97) (i32.const 99) (i32.const 107) (i32.const 97) (i32.const 103) (i32.const 101)) (i32.const 1)) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 7) (i32.const 46) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (if (if (result i32) (i32.eq (call $eqCI6At (local.get $p0) (i32.const 0) (i32.const 114) (i32.const 101) (i32.const 112) (i32.const 111) (i32.const 114) (i32.const 116)) (i32.const 1)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 6) (i32.const 46) (i32.const 119) (i32.const 114) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (if (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 115) (i32.const 116) (i32.const 111) (i32.const 114) (i32.const 97) (i32.const 103) (i32.const 101)) (i32.const 1)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 7) (i32.const 46) (i32.const 119) (i32.const 114) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 2))
          )
        )
        (if (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 109) (i32.const 97) (i32.const 110) (i32.const 105) (i32.const 102) (i32.const 101) (i32.const 115)) (i32.const 1)) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 7) (i32.const 116) (i32.const 46) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 19))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 99) (i32.const 111) (i32.const 109) (i32.const 112) (i32.const 105) (i32.const 108) (i32.const 101)) (i32.const 1)) (then (i32.eq (call $eqCI7At (local.get $p0) (i32.const 7) (i32.const 114) (i32.const 46) (i32.const 103) (i32.const 114) (i32.const 97) (i32.const 112) (i32.const 104)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI5At (local.get $p0) (i32.const 14) (i32.const 46) (i32.const 114) (i32.const 101) (i32.const 97) (i32.const 100)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 6))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 20))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (call $eqCI7At (local.get $p0) (i32.const 0) (i32.const 99) (i32.const 111) (i32.const 109) (i32.const 112) (i32.const 105) (i32.const 108) (i32.const 101)) (i32.const 1)) (then (i32.eq (call $eqCI7At (local.get $p0) (i32.const 7) (i32.const 114) (i32.const 46) (i32.const 103) (i32.const 114) (i32.const 97) (i32.const 112) (i32.const 104)) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (call $eqCI6At (local.get $p0) (i32.const 14) (i32.const 46) (i32.const 119) (i32.const 114) (i32.const 105) (i32.const 116) (i32.const 101)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "compilerMinCapabilityCode" (func $compilerMinCapabilityCode))

  ;; pure flow: gateV3BudgetVerdictK3
  (func $gateV3BudgetVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "gateV3BudgetVerdictK3" (func $gateV3BudgetVerdictK3))

)