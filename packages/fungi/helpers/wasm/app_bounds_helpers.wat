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
  (func $fungi_checked_add_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $r)) (i64.xor (local.get $b) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.mul (local.get $a) (local.get $b)))
    ;; no type is wider than i64 → detect overflow by dividing the product back; nested if guards a!=0.
    (if (i64.ne (local.get $a) (i64.const 0))
      (then (if (i64.ne (i64.div_s (local.get $r) (local.get $a)) (local.get $b)) (then unreachable))))
    (local.get $r))

  ;; pure flow: minInt
  (func $minInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "minInt" (func $minInt))

  ;; pure flow: maxInt
  (func $maxInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "maxInt" (func $maxInt))

  ;; pure flow: clampInt
  (func $clampInt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (local.get $p0)
  )
  (export "clampInt" (func $clampInt))

  ;; pure flow: inRangeIntK3
  (func $inRangeIntK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "inRangeIntK3" (func $inRangeIntK3))

  ;; pure flow: inRangeInt64K3
  (func $inRangeInt64K3 (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "inRangeInt64K3" (func $inRangeInt64K3))

  ;; pure flow: minI64
  (func $minI64 (param $p0 i64) (param $p1 i64) (result i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.le_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "minI64" (func $minI64))

  ;; pure flow: maxI64
  (func $maxI64 (param $p0 i64) (param $p1 i64) (result i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "maxI64" (func $maxI64))

  ;; pure flow: signedMinimum64
  (func $signedMinimum64 (result i64)
    (local $limb i64)
    (local $square i64)
    (local $zero i64)
    (local $eight i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $limb (i64.const -1073741824))
    (local.set $square (call $fungi_checked_mul_i64 (local.get $limb) (local.get $limb)))
    (local.set $zero (i64.const 0))
    (local.set $eight (i64.const 8))
    (call $fungi_checked_mul_i64 (call $fungi_checked_sub_i64 (local.get $zero) (local.get $square)) (local.get $eight))
  )
  (export "signedMinimum64" (func $signedMinimum64))

  ;; pure flow: signedMaximum64
  (func $signedMaximum64 (result i64)
    (local $minimum i64)
    (local $one i64)
    (local $zero i64)
    (local $next i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $minimum (call $signedMinimum64 ))
    (local.set $one (i64.const 1))
    (local.set $zero (i64.const 0))
    (local.set $next (call $fungi_checked_add_i64 (local.get $minimum) (local.get $one)))
    (call $fungi_checked_sub_i64 (local.get $zero) (local.get $next))
  )
  (export "signedMaximum64" (func $signedMaximum64))

  ;; pure flow: positiveOrZeroI64
  (func $positiveOrZeroI64 (param $p0 i64) (result i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.gt_s (local.get $p0) (i64.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (i64.const 0)
  )
  (export "positiveOrZeroI64" (func $positiveOrZeroI64))

  ;; pure flow: negativeOrZeroI64
  (func $negativeOrZeroI64 (param $p0 i64) (result i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (i64.const 0)
  )
  (export "negativeOrZeroI64" (func $negativeOrZeroI64))

  ;; pure flow: positiveAddOverflows
  (func $positiveAddOverflows (param $p0 i64) (param $p1 i64) (result i32)
    (local $positiveB i64)
    (local $mx i64)
    (local $threshold i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $positiveB (call $positiveOrZeroI64 (local.get $p1)))
    (local.set $mx (call $signedMaximum64 ))
    (local.set $threshold (call $fungi_checked_sub_i64 (local.get $mx) (local.get $positiveB)))
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $threshold))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "positiveAddOverflows" (func $positiveAddOverflows))

  ;; pure flow: negativeAddOverflows
  (func $negativeAddOverflows (param $p0 i64) (param $p1 i64) (result i32)
    (local $negativeB i64)
    (local $mn i64)
    (local $threshold i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $negativeB (call $negativeOrZeroI64 (local.get $p1)))
    (local.set $mn (call $signedMinimum64 ))
    (local.set $threshold (call $fungi_checked_sub_i64 (local.get $mn) (local.get $negativeB)))
    (if (i64.ge_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (local.get $threshold))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "negativeAddOverflows" (func $negativeAddOverflows))

  ;; pure flow: positiveSubOverflows
  (func $positiveSubOverflows (param $p0 i64) (param $p1 i64) (result i32)
    (local $positiveB i64)
    (local $mn i64)
    (local $threshold i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $positiveB (call $positiveOrZeroI64 (local.get $p1)))
    (local.set $mn (call $signedMinimum64 ))
    (local.set $threshold (call $fungi_checked_add_i64 (local.get $mn) (local.get $positiveB)))
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p0) (local.get $threshold))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "positiveSubOverflows" (func $positiveSubOverflows))

  ;; pure flow: negativeSubOverflows
  (func $negativeSubOverflows (param $p0 i64) (param $p1 i64) (result i32)
    (local $negativeB i64)
    (local $mx i64)
    (local $threshold i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $negativeB (call $negativeOrZeroI64 (local.get $p1)))
    (local.set $mx (call $signedMaximum64 ))
    (local.set $threshold (call $fungi_checked_add_i64 (local.get $mx) (local.get $negativeB)))
    (if (i64.ge_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $threshold))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "negativeSubOverflows" (func $negativeSubOverflows))

  ;; pure flow: addFitsI64K3
  (func $addFitsI64K3 (param $p0 i64) (param $p1 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $positiveAddOverflows (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $negativeAddOverflows (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "addFitsI64K3" (func $addFitsI64K3))

  ;; pure flow: subFitsI64K3
  (func $subFitsI64K3 (param $p0 i64) (param $p1 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $positiveSubOverflows (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $negativeSubOverflows (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "subFitsI64K3" (func $subFitsI64K3))

  ;; pure flow: checkedAddBoundedK3
  (func $checkedAddBoundedK3 (param $p0 i64) (param $p1 i64) (param $p2 i64) (param $p3 i64) (result i32)
    (local $s i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $addFitsI64K3 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $s (call $fungi_checked_add_i64 (local.get $p0) (local.get $p1)))
    (if (i64.lt_s (local.get $s) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $s) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "checkedAddBoundedK3" (func $checkedAddBoundedK3))

  ;; pure flow: checkedAddBounded
  (func $checkedAddBounded (param $p0 i64) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i64)
    (local $s i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $checkedAddBoundedK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (local.get $p4))
      )
    )
    (local.set $s (call $fungi_checked_add_i64 (local.get $p0) (local.get $p1)))
    (local.get $s)
  )
  (export "checkedAddBounded" (func $checkedAddBounded))

  ;; pure flow: checkedSubBoundedK3
  (func $checkedSubBoundedK3 (param $p0 i64) (param $p1 i64) (param $p2 i64) (param $p3 i64) (result i32)
    (local $d i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $subFitsI64K3 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $d (call $fungi_checked_sub_i64 (local.get $p0) (local.get $p1)))
    (if (i64.lt_s (local.get $d) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $d) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "checkedSubBoundedK3" (func $checkedSubBoundedK3))

  ;; pure flow: checkedSubBounded
  (func $checkedSubBounded (param $p0 i64) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i64)
    (local $d i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $checkedSubBoundedK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (local.get $p4))
      )
    )
    (local.set $d (call $fungi_checked_sub_i64 (local.get $p0) (local.get $p1)))
    (local.get $d)
  )
  (export "checkedSubBounded" (func $checkedSubBounded))

  ;; pure flow: validSliceRangeK3
  (func $validSliceRangeK3 (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i32)
    (local $room i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $room (call $fungi_checked_sub_i64 (local.get $p2) (local.get $p0)))
    (if (i64.gt_s (local.get $p1) (local.get $room))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validSliceRangeK3" (func $validSliceRangeK3))

  ;; pure flow: windowEnd
  (func $windowEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $e i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1073741823))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (local.set $e (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $e) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (local.get $e)
  )
  (export "windowEnd" (func $windowEnd))

  ;; pure flow: nextWindowStart
  (func $nextWindowStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $n i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1073741823))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (local.set $n (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $n) (local.get $p2))
      (then
        (return (local.get $p2))
      )
    )
    (local.get $n)
  )
  (export "nextWindowStart" (func $nextWindowStart))

  ;; pure flow: percentToBpsK3
  (func $percentToBpsK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 100))
  )
  (export "percentToBpsK3" (func $percentToBpsK3))

)