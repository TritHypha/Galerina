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

  ;; pure flow: leadingSpacesUpTo3
  (func $leadingSpacesUpTo3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 32))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 32))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 32))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 4)
  )
  (export "leadingSpacesUpTo3" (func $leadingSpacesUpTo3))

  ;; pure flow: stepWhileEqual
  (func $stepWhileEqual (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "stepWhileEqual" (func $stepWhileEqual))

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

  ;; pure flow: countRunFrom
  (func $countRunFrom (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $count i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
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
        (return (i32.const 0))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $count (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $eqBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (local.get $p3)))
        (local.set $count (call $addBitBounded (local.get $count) (local.get $m)))
        (local.set $i (call $stepWhileEqual (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $count)
  )
  (export "countRunFrom" (func $countRunFrom))

  ;; pure flow: fenceMarkerChar
  (func $fenceMarkerChar (param $p0 i32) (param $p1 i32) (result i32)
    (local $sp i32)
    (local $ch i32)
    (local $n i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $sp (call $leadingSpacesUpTo3 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $sp) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ch (call $unitAt (local.get $p0) (local.get $p1) (local.get $sp)))
    (if (i32.ne (local.get $ch) (i32.const 96))
      (then
        (if (i32.ne (local.get $ch) (i32.const 126))
          (then
            (return (i32.const 0))
          )
        )
        (local.set $n (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $sp) (i32.const 126)))
        (if (i32.ge_s (local.get $n) (i32.const 3))
          (then
            (return (i32.const 126))
          )
        )
        (return (i32.const 0))
      )
    )
    (local.set $n (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $sp) (i32.const 96)))
    (if (i32.ge_s (local.get $n) (i32.const 3))
      (then
        (return (i32.const 96))
      )
    )
    (i32.const 0)
  )
  (export "fenceMarkerChar" (func $fenceMarkerChar))

  ;; pure flow: fenceMarkerLen
  (func $fenceMarkerLen (param $p0 i32) (param $p1 i32) (result i32)
    (local $sp i32)
    (local $ch i32)
    (local $n i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $sp (call $leadingSpacesUpTo3 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $sp) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ch (call $unitAt (local.get $p0) (local.get $p1) (local.get $sp)))
    (if (i32.ne (local.get $ch) (i32.const 96))
      (then
        (if (i32.ne (local.get $ch) (i32.const 126))
          (then
            (return (i32.const 0))
          )
        )
        (local.set $n (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $sp) (i32.const 126)))
        (if (i32.ge_s (local.get $n) (i32.const 3))
          (then
            (return (local.get $n))
          )
        )
        (return (i32.const 0))
      )
    )
    (local.set $n (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $sp) (i32.const 96)))
    (if (i32.ge_s (local.get $n) (i32.const 3))
      (then
        (return (local.get $n))
      )
    )
    (i32.const 0)
  )
  (export "fenceMarkerLen" (func $fenceMarkerLen))

  ;; pure flow: andBit
  (func $andBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "andBit" (func $andBit))

  ;; pure flow: isSpaceOrTab
  (func $isSpaceOrTab (param $p0 i32) (result i32)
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
  (export "isSpaceOrTab" (func $isSpaceOrTab))

  ;; pure flow: allSpaceOrTabFrom
  (func $allSpaceOrTabFrom (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $isSpaceOrTab (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $ok (call $andBit (local.get $ok) (local.get $m)))
        (local.set $i (call $stepWhileEqual (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "allSpaceOrTabFrom" (func $allSpaceOrTabFrom))

  ;; pure flow: isFenceCloseLineK3
  (func $isFenceCloseLineK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $sp i32)
    (local $n i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.ne (local.get $p2) (i32.const 96))
      (then
        (if (i32.ne (local.get $p2) (i32.const 126))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.lt_s (local.get $p3) (i32.const 3))
          (then
            (return (i32.const 0))
          )
        )
        (local.set $sp (call $leadingSpacesUpTo3 (local.get $p0) (local.get $p1)))
        (if (i32.gt_s (local.get $sp) (i32.const 3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $sp)) (i32.const 126))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $n (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $sp) (i32.const 126)))
        (if (i32.lt_s (local.get $n) (local.get $p3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.gt_s (local.get $n) (i32.const 67108864))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $allSpaceOrTabFrom (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $sp) (local.get $n))) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $sp (call $leadingSpacesUpTo3 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $sp) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $sp)) (i32.const 96))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $n (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $sp) (i32.const 96)))
    (if (i32.lt_s (local.get $n) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $n) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $allSpaceOrTabFrom (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $sp) (local.get $n))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isFenceCloseLineK3" (func $isFenceCloseLineK3))

  ;; pure flow: isInlineSpanBodyCu
  (func $isInlineSpanBodyCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 96))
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
  (export "isInlineSpanBodyCu" (func $isInlineSpanBodyCu))

  ;; pure flow: scanInlineBodyWin
  (func $scanInlineBodyWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $count i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.lt_s (local.get $p3) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $count (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $isInlineSpanBodyCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $count (call $addBitBounded (local.get $count) (local.get $m)))
        (local.set $i (call $stepWhileEqual (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (if (i32.lt_s (local.get $count) (i32.const 0))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.gt_s (local.get $count) (i32.const 67108864))
      (then
        (return (local.get $p3))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p2) (local.get $count))
  )
  (export "scanInlineBodyWin" (func $scanInlineBodyWin))

  ;; pure flow: scanInlineBodyEnd
  (func $scanInlineBodyEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (local.set $end (call $scanInlineBodyWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $stopped (call $ltBit (local.get $end) (local.get $limit)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $end) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "scanInlineBodyEnd" (func $scanInlineBodyEnd))

  ;; pure flow: inlineCodeSpanEnd
  (func $inlineCodeSpanEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $openLen i32)
    (local $bodyStart i32)
    (local $bodyEnd i32)
    (local $closeLen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 96))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $openLen (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 96)))
    (if (i32.le_s (local.get $openLen) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $openLen) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bodyStart (call $fungi_checked_add_i32 (local.get $p2) (local.get $openLen)))
    (if (i32.ge_s (local.get $bodyStart) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bodyEnd (call $scanInlineBodyEnd (local.get $p0) (local.get $p1) (local.get $bodyStart)))
    (if (i32.le_s (local.get $bodyEnd) (local.get $bodyStart))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $bodyEnd) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $bodyEnd)) (i32.const 96))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $closeLen (call $countRunFrom (local.get $p0) (local.get $p1) (local.get $bodyEnd) (i32.const 96)))
    (if (i32.lt_s (local.get $closeLen) (local.get $openLen))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $bodyEnd) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $bodyEnd) (local.get $openLen))
  )
  (export "inlineCodeSpanEnd" (func $inlineCodeSpanEnd))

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

  ;; pure flow: nextInlineCodeSpanWin
  (func $nextInlineCodeSpanWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
        (local.set $end (call $inlineCodeSpanEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextInlineCodeSpanWin" (func $nextInlineCodeSpanWin))

  ;; pure flow: nextInlineCodeSpanStart
  (func $nextInlineCodeSpanStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (local.set $w (call $nextInlineCodeSpanWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextInlineCodeSpanStart" (func $nextInlineCodeSpanStart))

)