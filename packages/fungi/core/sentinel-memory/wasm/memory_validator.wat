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

  ;; pure flow: alignBytes
  (func $alignBytes (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 16)
  )
  (export "alignBytes" (func $alignBytes))

  ;; pure flow: isAlignedK3
  (func $isAlignedK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $rem (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $rem) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAlignedK3" (func $isAlignedK3))

  ;; pure flow: checkAlignedTrap
  (func $checkAlignedTrap (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $v i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $v (call $isAlignedK3 (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $v) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "checkAlignedTrap" (func $checkAlignedTrap))

  ;; pure flow: isInBoundsK3
  (func $isInBoundsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $avail i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $avail (call $fungi_checked_sub_i32 (local.get $p2) (local.get $p0)))
    (if (i32.gt_s (local.get $p1) (local.get $avail))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isInBoundsK3" (func $isInBoundsK3))

  ;; pure flow: checkInBoundsTrap
  (func $checkInBoundsTrap (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $v i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $v (call $isInBoundsK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $v) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 2)
  )
  (export "checkInBoundsTrap" (func $checkInBoundsTrap))

  ;; pure flow: alignUpK3
  (func $alignUpK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $rem (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $rem) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1073741823))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1073741823))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "alignUpK3" (func $alignUpK3))

  ;; pure flow: alignUpValue
  (func $alignUpValue (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $rem i32)
    (local $delta i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $rem (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $rem) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1073741823))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1073741823))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $rem) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $rem) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $delta (call $fungi_checked_sub_i32 (local.get $p1) (local.get $rem)))
    (if (i32.lt_s (local.get $delta) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $delta) (i32.const 1073741823))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $delta))
  )
  (export "alignUpValue" (func $alignUpValue))

)