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

  ;; pure flow: allowTok0
  (func $allowTok0 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok0" (func $allowTok0))

  ;; pure flow: allowTok1
  (func $allowTok1 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok1" (func $allowTok1))

  ;; pure flow: allowTok2
  (func $allowTok2 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok2" (func $allowTok2))

  ;; pure flow: allowTok3
  (func $allowTok3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 8)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok3" (func $allowTok3))

  ;; pure flow: allowTok4
  (func $allowTok4 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok4" (func $allowTok4))

  ;; pure flow: allowTok5
  (func $allowTok5 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok5" (func $allowTok5))

  ;; pure flow: allowTok6
  (func $allowTok6 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok6" (func $allowTok6))

  ;; pure flow: allowTok7
  (func $allowTok7 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok7" (func $allowTok7))

  ;; pure flow: allowTok8
  (func $allowTok8 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (i32.const 0) (local.get $p0) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "allowTok8" (func $allowTok8))

  ;; pure flow: ledgerAllowTokenK3
  (func $ledgerAllowTokenK3 (param $p0 i32) (result i32)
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
    (if (i32.eq (call $allowTok0 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok1 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok2 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok4 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok5 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok6 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok7 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $allowTok8 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ledgerAllowTokenK3" (func $ledgerAllowTokenK3))

)