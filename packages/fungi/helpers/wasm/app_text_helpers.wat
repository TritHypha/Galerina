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
  (func $fungi_slice_in_bounds_k3 (param $base i32) (param $len i32) (param $index i32) (param $elem_bytes i32) (result i32)
    ;; K3 bounded slice check: +1 ALLOW (proven aligned & in linear memory), 0 UNKNOWN (unsupported elem width), -1 DENY
    (if (i32.and (i32.ne (local.get $elem_bytes) (i32.const 1)) (i32.and (i32.ne (local.get $elem_bytes) (i32.const 4)) (i32.ne (local.get $elem_bytes) (i32.const 8)))) (then (return (i32.const 0))))
    (if (i32.lt_s (local.get $base) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $len) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $index) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.ge_s (local.get $index) (local.get $len)) (then (return (i32.const -1))))
    (if (i32.ne (i32.and (local.get $base) (i32.sub (local.get $elem_bytes) (i32.const 1))) (i32.const 0)) (then (return (i32.const -1))))
    (if (i64.gt_u
      (i64.add (i64.extend_i32_u (local.get $base)) (i64.mul (i64.extend_i32_u (local.get $len)) (i64.extend_i32_u (local.get $elem_bytes))))
      (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16)))
      (then (return (i32.const -1))))
    (i32.const 1))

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
    (local $hi i32)
    (local $lo i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32767))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $hi (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p2))))
    (local.set $lo (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (local.get $p2) (local.get $p2)) (i32.const 1))))
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $hi) (i32.const 256)) (local.get $lo))
  )
  (export "unitAt" (func $unitAt))

  ;; pure flow: incUnit
  (func $incUnit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 32768))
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
  (export "incUnit" (func $incUnit))

  ;; pure flow: stagedOk
  (func $stagedOk (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p1) (i32.const 2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "stagedOk" (func $stagedOk))

  ;; pure flow: isJsWhitespaceUnit
  (func $isJsWhitespaceUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 9)) (then (i32.le_s (local.get $p0) (i32.const 13))) (else (i32.const 0)))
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
  (export "isJsWhitespaceUnit" (func $isJsWhitespaceUnit))

  ;; pure flow: keepStartIfContent
  (func $keepStartIfContent (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (local.get $p0)
  )
  (export "keepStartIfContent" (func $keepStartIfContent))

  ;; pure flow: markSeenIfContent
  (func $markSeenIfContent (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markSeenIfContent" (func $markSeenIfContent))

  ;; pure flow: advanceWhileLeading
  (func $advanceWhileLeading (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
      (then
        (return (i32.const 32768))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p3))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p3))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "advanceWhileLeading" (func $advanceWhileLeading))

  ;; pure flow: trimStartUnit
  (func $trimStartUnit (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $start i32)
    (local $seen i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $ws i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (local.set $start (i32.const 0))
    (local.set $seen (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ws (call $isJsWhitespaceUnit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $start (call $keepStartIfContent (local.get $start) (local.get $seen) (local.get $i) (local.get $ws)))
        (local.set $seen (call $markSeenIfContent (local.get $seen) (local.get $ws)))
        (local.set $i (call $advanceWhileLeading (local.get $i) (local.get $seen) (local.get $ws) (local.get $units)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $seen) (i32.const 0))
      (then
        (return (local.get $units))
      )
    )
    (local.get $start)
  )
  (export "trimStartUnit" (func $trimStartUnit))

  ;; pure flow: extendEndIfContent
  (func $extendEndIfContent (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 32768))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (local.get $p0)
  )
  (export "extendEndIfContent" (func $extendEndIfContent))

  ;; pure flow: trimEndUnit
  (func $trimEndUnit (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $end i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (local.set $end (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $extendEndIfContent (local.get $end) (local.get $i) (call $isJsWhitespaceUnit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
        (br $while_loop_0)
      )
    )
    (local.get $end)
  )
  (export "trimEndUnit" (func $trimEndUnit))

  ;; pure flow: isNonBlankTrimmedK3
  (func $isNonBlankTrimmedK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $e i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $e (call $trimEndUnit (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $e) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $e) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isNonBlankTrimmedK3" (func $isNonBlankTrimmedK3))

  ;; pure flow: markDiff
  (func $markDiff (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markDiff" (func $markDiff))

  ;; pure flow: equalsStagedK3
  (func $equalsStagedK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $units i32)
    (local $diff i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $stagedOk (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (local.set $diff (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $diff (call $markDiff (local.get $diff) (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (call $unitAt (local.get $p2) (local.get $p3) (local.get $i))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $diff) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "equalsStagedK3" (func $equalsStagedK3))

  ;; pure flow: windowDiffers
  (func $windowDiffers (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $diff i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 32768))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (local.get $p5)) (i32.const 32768))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $diff (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p5)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $diff (call $markDiff (local.get $diff) (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $i))) (call $unitAt (local.get $p3) (local.get $p4) (local.get $i))))
        (local.set $i (call $incUnit (local.get $i) (local.get $p5)))
        (br $while_loop_0)
      )
    )
    (local.get $diff)
  )
  (export "windowDiffers" (func $windowDiffers))

  ;; pure flow: startsWithK3
  (func $startsWithK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $units i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $stagedOk (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $units (i32.div_s (local.get $p3) (i32.const 2)))
    (if (i32.eq (call $windowDiffers (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p2) (local.get $p3) (local.get $units)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "startsWithK3" (func $startsWithK3))

  ;; pure flow: endsWithK3
  (func $endsWithK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $units i32)
    (local $span i32)
    (local $offset i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $stagedOk (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p3) (i32.const 2)))
    (local.set $span (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p3)))
    (local.set $offset (i32.div_s (local.get $span) (i32.const 2)))
    (if (i32.eq (call $windowDiffers (local.get $p0) (local.get $p1) (local.get $offset) (local.get $p2) (local.get $p3) (local.get $units)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "endsWithK3" (func $endsWithK3))

  ;; pure flow: keepFound
  (func $keepFound (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "keepFound" (func $keepFound))

  ;; pure flow: indexOfBounded
  (func $indexOfBounded (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $needleUnits i32)
    (local $span i32)
    (local $last i32)
    (local $found i32)
    (local $scanned i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -3))
      )
    )
    (if (i32.ne (call $stagedOk (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const -3))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -3))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -3))
      )
    )
    (local.set $needleUnits (i32.div_s (local.get $p3) (i32.const 2)))
    (local.set $span (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p3)))
    (local.set $last (i32.div_s (local.get $span) (i32.const 2)))
    (local.set $found (i32.const -1))
    (local.set $scanned (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.gt_s (local.get $i) (local.get $last)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $searchFoundStep (local.get $found) (local.get $i) (local.get $scanned) (local.get $p4) (call $windowDiffersAt (local.get $p0) (local.get $p1) (local.get $i) (local.get $p2) (local.get $p3) (local.get $needleUnits) (local.get $scanned) (local.get $p4))))
        (local.set $scanned (call $searchScannedStep (local.get $scanned) (local.get $found) (local.get $p4)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $found) (local.get $last) (local.get $scanned) (local.get $p4)))
        (br $while_loop_0)
      )
    )
    (if (i32.ge_s (local.get $found) (i32.const 0))
      (then
        (return (local.get $found))
      )
    )
    (if (i32.le_s (local.get $scanned) (local.get $last))
      (then
        (return (i32.const -2))
      )
    )
    (i32.const -1)
  )
  (export "indexOfBounded" (func $indexOfBounded))

  ;; pure flow: windowDiffersAt
  (func $windowDiffersAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p6) (local.get $p7))
      (then
        (return (i32.const 1))
      )
    )
    (call $windowDiffers (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5))
  )
  (export "windowDiffersAt" (func $windowDiffersAt))

  ;; pure flow: searchFoundStep
  (func $searchFoundStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p2) (local.get $p3))
      (then
        (return (local.get $p0))
      )
    )
    (call $keepFound (local.get $p0) (local.get $p1) (local.get $p4))
  )
  (export "searchFoundStep" (func $searchFoundStep))

  ;; pure flow: searchScannedStep
  (func $searchScannedStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 32768))
      (then
        (return (local.get $p0))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "searchScannedStep" (func $searchScannedStep))

  ;; pure flow: nextSearchIndex
  (func $nextSearchIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.ge_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 32769))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "nextSearchIndex" (func $nextSearchIndex))

  ;; pure flow: isAsciiLetterUnit
  (func $isAsciiLetterUnit (param $p0 i32) (result i32)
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
    (i32.const 0)
  )
  (export "isAsciiLetterUnit" (func $isAsciiLetterUnit))

  ;; pure flow: isDigitUnit
  (func $isDigitUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDigitUnit" (func $isDigitUnit))

  ;; pure flow: isIdentStartUnit
  (func $isIdentStartUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiLetterUnit (local.get $p0)) (i32.const 1))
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
  (export "isIdentStartUnit" (func $isIdentStartUnit))

  ;; pure flow: isIdentPartUnit
  (func $isIdentPartUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isIdentStartUnit (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitUnit (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isIdentPartUnit" (func $isIdentPartUnit))

  ;; pure flow: markBad
  (func $markBad (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markBad" (func $markBad))

  ;; pure flow: isAsciiIdentK3
  (func $isAsciiIdentK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $bad i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (if (i32.eq (local.get $units) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isIdentStartUnit (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bad (i32.const 0))
    (local.set $i (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $bad (call $markBad (local.get $bad) (call $isIdentPartUnit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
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
  (export "isAsciiIdentK3" (func $isAsciiIdentK3))

  ;; pure flow: isSlugUnit
  (func $isSlugUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDigitUnit (local.get $p0)) (i32.const 1))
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
  (export "isSlugUnit" (func $isSlugUnit))

  ;; pure flow: markSlugEdge
  (func $markSlugEdge (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $lastUnit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $lastUnit (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1)))
    (if (i32.eq (local.get $p1) (local.get $lastUnit))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markSlugEdge" (func $markSlugEdge))

  ;; pure flow: markDoubleHyphen
  (func $markDoubleHyphen (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "markDoubleHyphen" (func $markDoubleHyphen))

  ;; pure flow: isSlugK3
  (func $isSlugK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $bad i32)
    (local $prev i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $u i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (if (i32.eq (local.get $units) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bad (i32.const 0))
    (local.set $prev (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $u (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $bad (call $markBad (local.get $bad) (call $isSlugUnit (local.get $u))))
        (local.set $bad (call $markSlugEdge (local.get $bad) (local.get $i) (local.get $units) (local.get $u)))
        (local.set $bad (call $markDoubleHyphen (local.get $bad) (local.get $prev) (local.get $u)))
        (local.set $prev (local.get $u))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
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
  (export "isSlugK3" (func $isSlugK3))

  ;; pure flow: isLowerHexUnit
  (func $isLowerHexUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitUnit (local.get $p0)) (i32.const 1))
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
  (export "isLowerHexUnit" (func $isLowerHexUnit))

  ;; pure flow: isAnyHexUnit
  (func $isAnyHexUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLowerHexUnit (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 70))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAnyHexUnit" (func $isAnyHexUnit))

  ;; pure flow: hexModeUnitOk
  (func $hexModeUnitOk (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $isLowerHexUnit (local.get $p0)))
      )
    )
    (call $isAnyHexUnit (local.get $p0))
  )
  (export "hexModeUnitOk" (func $hexModeUnitOk))

  ;; pure flow: isHexK3
  (func $isHexK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $units i32)
    (local $bad i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ne (local.get $p2) (i32.const 0)) (then (i32.ne (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (if (i32.eq (local.get $units) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bad (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $bad (call $markBad (local.get $bad) (call $hexModeUnitOk (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (local.get $p2))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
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
  (export "isHexK3" (func $isHexK3))

  ;; pure flow: decimalStart
  (func $decimalStart (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "decimalStart" (func $decimalStart))

  ;; pure flow: isDecimalDigitsK3
  (func $isDecimalDigitsK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $start i32)
    (local $bad i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (if (i32.eq (local.get $units) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $start (call $decimalStart (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))))
    (if (if (result i32) (i32.eq (local.get $start) (i32.const 1)) (then (i32.eq (local.get $units) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bad (i32.const 0))
    (local.set $i (local.get $start))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $bad (call $markBad (local.get $bad) (call $isDigitUnit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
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
  (export "isDecimalDigitsK3" (func $isDecimalDigitsK3))

  ;; pure flow: isSemverIdentUnit
  (func $isSemverIdentUnit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitUnit (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isAsciiLetterUnit (local.get $p0)) (i32.const 1))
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
  (export "isSemverIdentUnit" (func $isSemverIdentUnit))

  ;; pure flow: numericStep
  (func $numericStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isDigitUnit (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.eq (local.get $p1) (i32.const 48))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 2)
  )
  (export "numericStep" (func $numericStep))

  ;; pure flow: numericDone
  (func $numericDone (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "numericDone" (func $numericDone))

  ;; pure flow: preStep
  (func $preStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $n i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (call $isSemverIdentUnit (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $isDigitUnit (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (local.set $n (call $numericStep (local.get $p2) (local.get $p1)))
    (if (i32.eq (local.get $n) (i32.const 3))
      (then
        (return (i32.const 5))
      )
    )
    (local.get $n)
  )
  (export "preStep" (func $preStep))

  ;; pure flow: preNumericPart
  (func $preNumericPart (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p0)
  )
  (export "preNumericPart" (func $preNumericPart))

  ;; pure flow: preDone
  (func $preDone (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (call $numericDone (call $preNumericPart (local.get $p0)))
  )
  (export "preDone" (func $preDone))

  ;; pure flow: buildStep
  (func $buildStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $isSemverIdentUnit (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "buildStep" (func $buildStep))

  ;; pure flow: isSemverK3
  (func $isSemverK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $phase i32)
    (local $core i32)
    (local $pre i32)
    (local $bld i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $u i32)
    (local $next i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (if (i32.eq (local.get $units) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $phase (i32.const 0))
    (local.set $core (i32.const 0))
    (local.set $pre (i32.const 0))
    (local.set $bld (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $u (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $next (call $semverStep (local.get $phase) (local.get $core) (local.get $pre) (local.get $bld) (local.get $u)))
        (local.set $core (call $semverCoreAfter (local.get $phase) (local.get $core) (local.get $pre) (local.get $bld) (local.get $u)))
        (local.set $pre (call $semverPreAfter (local.get $phase) (local.get $core) (local.get $pre) (local.get $bld) (local.get $u)))
        (local.set $bld (call $semverBuildAfter (local.get $phase) (local.get $core) (local.get $pre) (local.get $bld) (local.get $u)))
        (local.set $phase (local.get $next))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $phase) (i32.const 9))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $phase) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $phase) (i32.const 2)) (then (i32.eq (call $numericDone (local.get $core)) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $phase) (i32.const 3)) (then (i32.eq (call $preDone (local.get $pre)) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $phase) (i32.const 4)) (then (i32.ne (local.get $bld) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isSemverK3" (func $isSemverK3))

  ;; pure flow: semverStep
  (func $semverStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 2))
      (then
        (return (call $semverCoreStep (local.get $p0) (local.get $p1) (local.get $p4)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $semverPrePhaseStep (local.get $p2) (local.get $p4)))
      )
    )
    (call $semverBuildPhaseStep (local.get $p3) (local.get $p4))
  )
  (export "semverStep" (func $semverStep))

  ;; pure flow: semverCoreStep
  (func $semverCoreStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $nextPhase i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 46))
      (then
        (if (i32.eq (call $numericDone (local.get $p1)) (i32.const 0))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.lt_s (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.ge_s (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 9))
          )
        )
        (local.set $nextPhase (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
        (return (local.get $nextPhase))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 45))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.eq (call $numericDone (local.get $p1)) (i32.const 0))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 43))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.eq (call $numericDone (local.get $p1)) (i32.const 0))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $numericStep (local.get $p1) (local.get $p2)) (i32.const 3))
      (then
        (return (i32.const 9))
      )
    )
    (local.get $p0)
  )
  (export "semverCoreStep" (func $semverCoreStep))

  ;; pure flow: semverPrePhaseStep
  (func $semverPrePhaseStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 43))
      (then
        (if (i32.eq (call $preDone (local.get $p0)) (i32.const 0))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 46))
      (then
        (if (i32.eq (call $preDone (local.get $p0)) (i32.const 0))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $preStep (local.get $p0) (local.get $p1) (call $preNumericPart (local.get $p0))) (i32.const 5))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 3)
  )
  (export "semverPrePhaseStep" (func $semverPrePhaseStep))

  ;; pure flow: semverBuildPhaseStep
  (func $semverBuildPhaseStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 46))
      (then
        (if (i32.ne (local.get $p0) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (return (i32.const 4))
      )
    )
    (if (i32.eq (call $buildStep (local.get $p0) (local.get $p1)) (i32.const 2))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 4)
  )
  (export "semverBuildPhaseStep" (func $semverBuildPhaseStep))

  ;; pure flow: semverCoreAfter
  (func $semverCoreAfter (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 45))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 43))
      (then
        (return (local.get $p1))
      )
    )
    (call $numericStep (local.get $p1) (local.get $p4))
  )
  (export "semverCoreAfter" (func $semverCoreAfter))

  ;; pure flow: semverPreAfter
  (func $semverPreAfter (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (local.get $p2))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 2)) (then (i32.eq (local.get $p4) (i32.const 45))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 3))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 43))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (call $preStep (local.get $p2) (local.get $p4) (call $preNumericPart (local.get $p2)))
  )
  (export "semverPreAfter" (func $semverPreAfter))

  ;; pure flow: semverBuildAfter
  (func $semverBuildAfter (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (local.get $p3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 2)) (then (i32.eq (local.get $p4) (i32.const 43))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 3)) (then (i32.eq (local.get $p4) (i32.const 43))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 4))
      (then
        (return (local.get $p3))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (call $buildStep (local.get $p3) (local.get $p4))
  )
  (export "semverBuildAfter" (func $semverBuildAfter))

  ;; pure flow: isSafePathSegmentK3
  (func $isSafePathSegmentK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $bad i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (if (i32.eq (local.get $units) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $units) (i32.const 1)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $units) (i32.const 2)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 46))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 46))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $bad (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $bad (call $markBad (local.get $bad) (call $isPathSegmentUnitOk (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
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
  (export "isSafePathSegmentK3" (func $isSafePathSegmentK3))

  ;; pure flow: isPathSegmentUnitOk
  (func $isPathSegmentUnitOk (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isPathSegmentUnitOk" (func $isPathSegmentUnitOk))

  ;; pure flow: isSingleLineUnitOk
  (func $isSingleLineUnitOk (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 127)) (then (i32.le_s (local.get $p0) (i32.const 159))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isSingleLineUnitOk" (func $isSingleLineUnitOk))

  ;; pure flow: isSafeSingleLineK3
  (func $isSafeSingleLineK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $units i32)
    (local $bad i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $stagedOk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (local.set $bad (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $bad (call $markBad (local.get $bad) (call $isSingleLineUnitOk (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))))
        (local.set $i (call $incUnit (local.get $i) (local.get $units)))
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
  (export "isSafeSingleLineK3" (func $isSafeSingleLineK3))

)