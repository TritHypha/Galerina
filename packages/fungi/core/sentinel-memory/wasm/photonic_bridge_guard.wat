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

  ;; pure flow: channelStride
  (func $channelStride (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 2048)
  )
  (export "channelStride" (func $channelStride))

  ;; pure flow: channelMaxInts
  (func $channelMaxInts (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 512)
  )
  (export "channelMaxInts" (func $channelMaxInts))

  ;; pure flow: attachExternalBusK3
  (func $attachExternalBusK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "attachExternalBusK3" (func $attachExternalBusK3))

  ;; pure flow: channelOpenTrap
  (func $channelOpenTrap (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $maxBase i32)
    (local $maxId i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 14))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 14))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2048))
      (then
        (return (i32.const 2))
      )
    )
    (local.set $maxBase (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2048)))
    (local.set $maxId (i32.div_s (local.get $maxBase) (i32.const 2048)))
    (if (i32.gt_s (local.get $p0) (local.get $maxId))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "channelOpenTrap" (func $channelOpenTrap))

  ;; pure flow: channelOpenK3
  (func $channelOpenK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $trap i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $trap (call $channelOpenTrap (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $trap) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "channelOpenK3" (func $channelOpenK3))

  ;; pure flow: channelAccessK3
  (func $channelAccessK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $avail i32)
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
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 512))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $avail (call $fungi_checked_sub_i32 (i32.const 512) (local.get $p0)))
    (if (i32.gt_s (local.get $p1) (local.get $avail))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "channelAccessK3" (func $channelAccessK3))

  ;; pure flow: channelByteOffset
  (func $channelByteOffset (param $p0 i32) (param $p1 i32) (result i32)
    (local $base i32)
    (local $rel i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1048574))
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
    (local.set $base (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2048)))
    (local.set $rel (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 4)))
    (call $fungi_checked_add_i32 (local.get $base) (local.get $rel))
  )
  (export "channelByteOffset" (func $channelByteOffset))

  ;; pure flow: busIntegrityK3
  (func $busIntegrityK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "busIntegrityK3" (func $busIntegrityK3))

)