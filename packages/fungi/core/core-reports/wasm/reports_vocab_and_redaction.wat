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

  ;; pure flow: eqLit_0_allowed
  (func $eqLit_0_allowed (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_0_allowed" (func $eqLit_0_allowed))

  ;; pure flow: eqLit_1_denied
  (func $eqLit_1_denied (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_1_denied" (func $eqLit_1_denied))

  ;; pure flow: eqLit_2_warning
  (func $eqLit_2_warning (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_2_warning" (func $eqLit_2_warning))

  ;; pure flow: eqLit_3_error
  (func $eqLit_3_error (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_3_error" (func $eqLit_3_error))

  ;; pure flow: eqLit_4_executed
  (func $eqLit_4_executed (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_4_executed" (func $eqLit_4_executed))

  ;; pure flow: eqLit_5_verified
  (func $eqLit_5_verified (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_5_verified" (func $eqLit_5_verified))

  ;; pure flow: eqLit_6_started
  (func $eqLit_6_started (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_6_started" (func $eqLit_6_started))

  ;; pure flow: eqLit_7_running
  (func $eqLit_7_running (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_7_running" (func $eqLit_7_running))

  ;; pure flow: eqLit_8_completed
  (func $eqLit_8_completed (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_8_completed" (func $eqLit_8_completed))

  ;; pure flow: eqLit_9_failed
  (func $eqLit_9_failed (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_9_failed" (func $eqLit_9_failed))

  ;; pure flow: eqLit_10_fallback
  (func $eqLit_10_fallback (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_10_fallback" (func $eqLit_10_fallback))

  ;; pure flow: eqLit_11_deferred
  (func $eqLit_11_deferred (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_11_deferred" (func $eqLit_11_deferred))

  ;; pure flow: eqLit_12_proof
  (func $eqLit_12_proof (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_12_proof" (func $eqLit_12_proof))

  ;; pure flow: eqLit_13_denial
  (func $eqLit_13_denial (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_13_denial" (func $eqLit_13_denial))

  ;; pure flow: eqLit_14_evidence
  (func $eqLit_14_evidence (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_14_evidence" (func $eqLit_14_evidence))

  ;; pure flow: eqLit_15_manifest
  (func $eqLit_15_manifest (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_15_manifest" (func $eqLit_15_manifest))

  ;; pure flow: eqLit_16_policy
  (func $eqLit_16_policy (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_16_policy" (func $eqLit_16_policy))

  ;; pure flow: eqLit_17_cpu
  (func $eqLit_17_cpu (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_17_cpu" (func $eqLit_17_cpu))

  ;; pure flow: eqLit_18_node
  (func $eqLit_18_node (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_18_node" (func $eqLit_18_node))

  ;; pure flow: eqLit_19_wasm
  (func $eqLit_19_wasm (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_19_wasm" (func $eqLit_19_wasm))

  ;; pure flow: eqLit_20_browser_wasm
  (func $eqLit_20_browser_wasm (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_20_browser_wasm" (func $eqLit_20_browser_wasm))

  ;; pure flow: eqLit_21_wasi
  (func $eqLit_21_wasi (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_21_wasi" (func $eqLit_21_wasi))

  ;; pure flow: eqLit_22_gpu
  (func $eqLit_22_gpu (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_22_gpu" (func $eqLit_22_gpu))

  ;; pure flow: eqLit_23_optical_io
  (func $eqLit_23_optical_io (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_23_optical_io" (func $eqLit_23_optical_io))

  ;; pure flow: eqLit_24_photonic
  (func $eqLit_24_photonic (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_24_photonic" (func $eqLit_24_photonic))

  ;; pure flow: eqLit_25_native
  (func $eqLit_25_native (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_25_native" (func $eqLit_25_native))

  ;; pure flow: eqLit_26_serverless
  (func $eqLit_26_serverless (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_26_serverless" (func $eqLit_26_serverless))

  ;; pure flow: eqLit_27_edge
  (func $eqLit_27_edge (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_27_edge" (func $eqLit_27_edge))

  ;; pure flow: eqLit_28_effect
  (func $eqLit_28_effect (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_28_effect" (func $eqLit_28_effect))

  ;; pure flow: eqLit_29_capability
  (func $eqLit_29_capability (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_29_capability" (func $eqLit_29_capability))

  ;; pure flow: eqLit_30_boundary
  (func $eqLit_30_boundary (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_30_boundary" (func $eqLit_30_boundary))

  ;; pure flow: eqLit_31_secret
  (func $eqLit_31_secret (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_31_secret" (func $eqLit_31_secret))

  ;; pure flow: eqLit_32_network
  (func $eqLit_32_network (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_32_network" (func $eqLit_32_network))

  ;; pure flow: eqLit_33_GET
  (func $eqLit_33_GET (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 71))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_33_GET" (func $eqLit_33_GET))

  ;; pure flow: eqLit_34_POST
  (func $eqLit_34_POST (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 79))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 83))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_34_POST" (func $eqLit_34_POST))

  ;; pure flow: eqLit_35_PUT
  (func $eqLit_35_PUT (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 85))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_35_PUT" (func $eqLit_35_PUT))

  ;; pure flow: eqLit_36_PATCH
  (func $eqLit_36_PATCH (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 67))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 72))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_36_PATCH" (func $eqLit_36_PATCH))

  ;; pure flow: eqLit_37_DELETE
  (func $eqLit_37_DELETE (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 76))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_37_DELETE" (func $eqLit_37_DELETE))

  ;; pure flow: eqLit_38_HEAD
  (func $eqLit_38_HEAD (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 72))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_38_HEAD" (func $eqLit_38_HEAD))

  ;; pure flow: eqLit_39_OPTIONS
  (func $eqLit_39_OPTIONS (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 79))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 79))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 78))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 83))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_39_OPTIONS" (func $eqLit_39_OPTIONS))

  ;; pure flow: eqLit_40_required
  (func $eqLit_40_required (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 113))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_40_required" (func $eqLit_40_required))

  ;; pure flow: eqLit_41_optional
  (func $eqLit_41_optional (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_41_optional" (func $eqLit_41_optional))

  ;; pure flow: eqLit_42_none
  (func $eqLit_42_none (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_42_none" (func $eqLit_42_none))

  ;; pure flow: eqLit_43_log
  (func $eqLit_43_log (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_43_log" (func $eqLit_43_log))

  ;; pure flow: eqLit_44_info
  (func $eqLit_44_info (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_44_info" (func $eqLit_44_info))

  ;; pure flow: eqLit_45_warn
  (func $eqLit_45_warn (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_45_warn" (func $eqLit_45_warn))

  ;; pure flow: eqLit_46_debug
  (func $eqLit_46_debug (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_46_debug" (func $eqLit_46_debug))

  ;; pure flow: eqLit_47_dump
  (func $eqLit_47_dump (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_47_dump" (func $eqLit_47_dump))

  ;; pure flow: eqLit_48_scope
  (func $eqLit_48_scope (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_48_scope" (func $eqLit_48_scope))

  ;; pure flow: eqLit_49_vars
  (func $eqLit_49_vars (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_49_vars" (func $eqLit_49_vars))

  ;; pure flow: eqLit_50_runtime
  (func $eqLit_50_runtime (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_50_runtime" (func $eqLit_50_runtime))

  ;; pure flow: eqLit_51_data
  (func $eqLit_51_data (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_51_data" (func $eqLit_51_data))

  ;; pure flow: eqLit_52_unknown
  (func $eqLit_52_unknown (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_52_unknown" (func $eqLit_52_unknown))

  ;; pure flow: eqLit_53_allow
  (func $eqLit_53_allow (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_53_allow" (func $eqLit_53_allow))

  ;; pure flow: eqLit_54_deny
  (func $eqLit_54_deny (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_54_deny" (func $eqLit_54_deny))

  ;; pure flow: eqLit_55_abstain
  (func $eqLit_55_abstain (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_55_abstain" (func $eqLit_55_abstain))

  ;; pure flow: eqLit_56_duplicate_id
  (func $eqLit_56_duplicate_id (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_56_duplicate_id" (func $eqLit_56_duplicate_id))

  ;; pure flow: eqLit_57_contradictory_decision
  (func $eqLit_57_contradictory_decision (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 22))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 17)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 18)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 19)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 20)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 21)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_57_contradictory_decision" (func $eqLit_57_contradictory_decision))

  ;; pure flow: eqLit_58_unknown_reference
  (func $eqLit_58_unknown_reference (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 17))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_58_unknown_reference" (func $eqLit_58_unknown_reference))

  ;; pure flow: eqLit_59_priority_tie
  (func $eqLit_59_priority_tie (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_59_priority_tie" (func $eqLit_59_priority_tie))

  ;; pure flow: eqLit_60_deny_default
  (func $eqLit_60_deny_default (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_60_deny_default" (func $eqLit_60_deny_default))

  ;; pure flow: eqLit_61_conflicts_present
  (func $eqLit_61_conflicts_present (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 17))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_61_conflicts_present" (func $eqLit_61_conflicts_present))

  ;; pure flow: eqLit_62_unknown_policies
  (func $eqLit_62_unknown_policies (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_62_unknown_policies" (func $eqLit_62_unknown_policies))

  ;; pure flow: eqLit_63_allow_present
  (func $eqLit_63_allow_present (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 13))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_63_allow_present" (func $eqLit_63_allow_present))

  ;; pure flow: eqLit_64_empty
  (func $eqLit_64_empty (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_64_empty" (func $eqLit_64_empty))

  ;; pure flow: eqLit_65_low
  (func $eqLit_65_low (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_65_low" (func $eqLit_65_low))

  ;; pure flow: eqLit_66_medium
  (func $eqLit_66_medium (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_66_medium" (func $eqLit_66_medium))

  ;; pure flow: eqLit_67_high
  (func $eqLit_67_high (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_67_high" (func $eqLit_67_high))

  ;; pure flow: eqLit_68_critical
  (func $eqLit_68_critical (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_68_critical" (func $eqLit_68_critical))

  ;; pure flow: eqLit_69_malicious_data
  (func $eqLit_69_malicious_data (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_69_malicious_data" (func $eqLit_69_malicious_data))

  ;; pure flow: eqLit_70_exploit_resistance
  (func $eqLit_70_exploit_resistance (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 18))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 17)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_70_exploit_resistance" (func $eqLit_70_exploit_resistance))

  ;; pure flow: eqLit_71_resource_budget
  (func $eqLit_71_resource_budget (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 15))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_71_resource_budget" (func $eqLit_71_resource_budget))

  ;; pure flow: eqLit_72_taint_flow
  (func $eqLit_72_taint_flow (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_72_taint_flow" (func $eqLit_72_taint_flow))

  ;; pure flow: eqLit_73_hardware_risk
  (func $eqLit_73_hardware_risk (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 13))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_73_hardware_risk" (func $eqLit_73_hardware_risk))

  ;; pure flow: eqLit_74_npu
  (func $eqLit_74_npu (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_74_npu" (func $eqLit_74_npu))

  ;; pure flow: eqLit_75_tpu
  (func $eqLit_75_tpu (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_75_tpu" (func $eqLit_75_tpu))

  ;; pure flow: eqLit_76_vpu
  (func $eqLit_76_vpu (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_76_vpu" (func $eqLit_76_vpu))

  ;; pure flow: eqLit_77_fpga
  (func $eqLit_77_fpga (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_77_fpga" (func $eqLit_77_fpga))

  ;; pure flow: eqLit_78_asic
  (func $eqLit_78_asic (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_78_asic" (func $eqLit_78_asic))

  ;; pure flow: eqLit_79_available
  (func $eqLit_79_available (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_79_available" (func $eqLit_79_available))

  ;; pure flow: eqLit_80_planning_only
  (func $eqLit_80_planning_only (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 13))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_80_planning_only" (func $eqLit_80_planning_only))

  ;; pure flow: eqLit_81_unavailable
  (func $eqLit_81_unavailable (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_81_unavailable" (func $eqLit_81_unavailable))

  ;; pure flow: eqLit_82_fp32
  (func $eqLit_82_fp32 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 51))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 50))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_82_fp32" (func $eqLit_82_fp32))

  ;; pure flow: eqLit_83_fp16
  (func $eqLit_83_fp16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 54))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_83_fp16" (func $eqLit_83_fp16))

  ;; pure flow: eqLit_84_bf16
  (func $eqLit_84_bf16 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 54))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_84_bf16" (func $eqLit_84_bf16))

  ;; pure flow: eqLit_85_int8
  (func $eqLit_85_int8 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 56))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_85_int8" (func $eqLit_85_int8))

  ;; pure flow: eqLit_86_int4
  (func $eqLit_86_int4 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 52))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_86_int4" (func $eqLit_86_int4))

  ;; pure flow: eqLit_87_binary
  (func $eqLit_87_binary (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_87_binary" (func $eqLit_87_binary))

  ;; pure flow: eqLit_88_ternary
  (func $eqLit_88_ternary (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_88_ternary" (func $eqLit_88_ternary))

  ;; pure flow: eqLit_89_mixed
  (func $eqLit_89_mixed (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_89_mixed" (func $eqLit_89_mixed))

  ;; pure flow: eqLit_90_execution_queued
  (func $eqLit_90_execution_queued (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 113))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_90_execution_queued" (func $eqLit_90_execution_queued))

  ;; pure flow: eqLit_91_task_scheduled
  (func $eqLit_91_task_scheduled (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_91_task_scheduled" (func $eqLit_91_task_scheduled))

  ;; pure flow: eqLit_92_fungi_audit_codes
  (func $eqLit_92_fungi_audit_codes (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 17))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_92_fungi_audit_codes" (func $eqLit_92_fungi_audit_codes))

  ;; pure flow: eqLit_93_audit_categories_10
  (func $eqLit_93_audit_categories_10 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 19))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 17)) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 18)) (i32.const 48))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_93_audit_categories_10" (func $eqLit_93_audit_categories_10))

  ;; pure flow: eqLit_94_v1_trace_correlation
  (func $eqLit_94_v1_trace_correlation (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 20))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 17)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 18)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 19)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_94_v1_trace_correlation" (func $eqLit_94_v1_trace_correlation))

  ;; pure flow: eqLit_95_scheduler_as_v1
  (func $eqLit_95_scheduler_as_v1 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 15))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_95_scheduler_as_v1" (func $eqLit_95_scheduler_as_v1))

  ;; pure flow: eqLit_96_lease
  (func $eqLit_96_lease (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_96_lease" (func $eqLit_96_lease))

  ;; pure flow: eqLit_97_vokLease
  (func $eqLit_97_vokLease (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 76))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_97_vokLease" (func $eqLit_97_vokLease))

  ;; pure flow: eqLit_98_vokDecision
  (func $eqLit_98_vokDecision (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_98_vokDecision" (func $eqLit_98_vokDecision))

  ;; pure flow: eqLit_99_decision
  (func $eqLit_99_decision (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_99_decision" (func $eqLit_99_decision))

  ;; pure flow: eqLit_100_grant
  (func $eqLit_100_grant (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_100_grant" (func $eqLit_100_grant))

  ;; pure flow: eqLit_101_receipt
  (func $eqLit_101_receipt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_101_receipt" (func $eqLit_101_receipt))

  ;; pure flow: eqLit_102_admission
  (func $eqLit_102_admission (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_102_admission" (func $eqLit_102_admission))

  ;; pure flow: eqLit_103_admissionToken
  (func $eqLit_103_admissionToken (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_103_admissionToken" (func $eqLit_103_admissionToken))

  ;; pure flow: eqLit_104_capabilityToken
  (func $eqLit_104_capabilityToken (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 15))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_104_capabilityToken" (func $eqLit_104_capabilityToken))

  ;; pure flow: eqLit_105_executor
  (func $eqLit_105_executor (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_105_executor" (func $eqLit_105_executor))

  ;; pure flow: eqLit_106_dispatch
  (func $eqLit_106_dispatch (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_106_dispatch" (func $eqLit_106_dispatch))

  ;; pure flow: eqLit_107_authority
  (func $eqLit_107_authority (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_107_authority" (func $eqLit_107_authority))

  ;; pure flow: eqLit_108_kernel
  (func $eqLit_108_kernel (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_108_kernel" (func $eqLit_108_kernel))

  ;; pure flow: eqLit_109_traceId
  (func $eqLit_109_traceId (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_109_traceId" (func $eqLit_109_traceId))

  ;; pure flow: eqLit_110_FUNGI_AUDIT
  (func $eqLit_110_FUNGI_AUDIT (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 70))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 85))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 78))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 71))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 85))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 68))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_110_FUNGI_AUDIT" (func $eqLit_110_FUNGI_AUDIT))

  ;; pure flow: eqLit_111_categoryTen
  (func $eqLit_111_categoryTen (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_111_categoryTen" (func $eqLit_111_categoryTen))

  ;; pure flow: eqLit_112_public
  (func $eqLit_112_public (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_112_public" (func $eqLit_112_public))

  ;; pure flow: eqLit_113_internal
  (func $eqLit_113_internal (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_113_internal" (func $eqLit_113_internal))

  ;; pure flow: eqLit_114_confidential
  (func $eqLit_114_confidential (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_114_confidential" (func $eqLit_114_confidential))

  ;; pure flow: eqLit_115_restricted
  (func $eqLit_115_restricted (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqLit_115_restricted" (func $eqLit_115_restricted))

  ;; pure flow: isRuntimeAuditStatusK3
  (func $isRuntimeAuditStatusK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_0_allowed (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_1_denied (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_2_warning (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_3_error (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_4_executed (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_5_verified (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRuntimeAuditStatusK3" (func $isRuntimeAuditStatusK3))

  ;; pure flow: isRuntimeAuditStatusV01K3
  (func $isRuntimeAuditStatusV01K3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_6_started (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_7_running (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_8_completed (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_1_denied (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_9_failed (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_10_fallback (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_11_deferred (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRuntimeAuditStatusV01K3" (func $isRuntimeAuditStatusV01K3))

  ;; pure flow: isRuntimeAuditRefTypeK3
  (func $isRuntimeAuditRefTypeK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_12_proof (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_13_denial (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_14_evidence (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_15_manifest (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_16_policy (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRuntimeAuditRefTypeK3" (func $isRuntimeAuditRefTypeK3))

  ;; pure flow: isRuntimeTargetK3
  (func $isRuntimeTargetK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_17_cpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_18_node (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_19_wasm (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_20_browser_wasm (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_21_wasi (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_22_gpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_23_optical_io (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_24_photonic (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_25_native (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_26_serverless (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_27_edge (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRuntimeTargetK3" (func $isRuntimeTargetK3))

  ;; pure flow: isRuntimeAuditCategoryK3
  (func $isRuntimeAuditCategoryK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_28_effect (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_29_capability (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_30_boundary (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_31_secret (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_32_network (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_16_policy (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_13_denial (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_12_proof (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRuntimeAuditCategoryK3" (func $isRuntimeAuditCategoryK3))

  ;; pure flow: isDenialCategoryK3
  (func $isDenialCategoryK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_28_effect (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_29_capability (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_30_boundary (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_31_secret (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_32_network (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_16_policy (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDenialCategoryK3" (func $isDenialCategoryK3))

  ;; pure flow: isHttpMethodK3
  (func $isHttpMethodK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_33_GET (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_34_POST (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_35_PUT (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_36_PATCH (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_37_DELETE (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_38_HEAD (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_39_OPTIONS (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isHttpMethodK3" (func $isHttpMethodK3))

  ;; pure flow: isAuthValueK3
  (func $isAuthValueK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_40_required (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_41_optional (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_42_none (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAuthValueK3" (func $isAuthValueK3))

  ;; pure flow: isConsoleLevelK3
  (func $isConsoleLevelK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_43_log (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_44_info (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_45_warn (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_3_error (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_46_debug (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_47_dump (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_48_scope (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_49_vars (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isConsoleLevelK3" (func $isConsoleLevelK3))

  ;; pure flow: isPolicyKindK3
  (func $isPolicyKindK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_32_network (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_29_capability (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_28_effect (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_50_runtime (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_51_data (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_52_unknown (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPolicyKindK3" (func $isPolicyKindK3))

  ;; pure flow: isPolicyDecisionK3
  (func $isPolicyDecisionK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_53_allow (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_54_deny (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_55_abstain (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPolicyDecisionK3" (func $isPolicyDecisionK3))

  ;; pure flow: isPolicyConflictKindK3
  (func $isPolicyConflictKindK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_56_duplicate_id (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_57_contradictory_decision (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_58_unknown_reference (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_59_priority_tie (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPolicyConflictKindK3" (func $isPolicyConflictKindK3))

  ;; pure flow: isPolicyAiTokenK3
  (func $isPolicyAiTokenK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_60_deny_default (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_61_conflicts_present (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_62_unknown_policies (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_63_allow_present (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_64_empty (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPolicyAiTokenK3" (func $isPolicyAiTokenK3))

  ;; pure flow: isRiskSeverityK3
  (func $isRiskSeverityK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_44_info (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_65_low (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_66_medium (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_67_high (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_68_critical (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRiskSeverityK3" (func $isRiskSeverityK3))

  ;; pure flow: isRiskKindK3
  (func $isRiskKindK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_69_malicious_data (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_70_exploit_resistance (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_71_resource_budget (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_72_taint_flow (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_73_hardware_risk (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRiskKindK3" (func $isRiskKindK3))

  ;; pure flow: isSpecialistHardwareClassK3
  (func $isSpecialistHardwareClassK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_17_cpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_22_gpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_74_npu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_75_tpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_76_vpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_77_fpga (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_78_asic (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSpecialistHardwareClassK3" (func $isSpecialistHardwareClassK3))

  ;; pure flow: isSpecialistAvailabilityK3
  (func $isSpecialistAvailabilityK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_79_available (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_80_planning_only (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_81_unavailable (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_52_unknown (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSpecialistAvailabilityK3" (func $isSpecialistAvailabilityK3))

  ;; pure flow: isSpecialistPrecisionK3
  (func $isSpecialistPrecisionK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_82_fp32 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_83_fp16 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_84_bf16 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_85_int8 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_86_int4 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_87_binary (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_88_ternary (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_89_mixed (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSpecialistPrecisionK3" (func $isSpecialistPrecisionK3))

  ;; pure flow: isFallbackTargetK3
  (func $isFallbackTargetK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_17_cpu (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_19_wasm (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_42_none (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isFallbackTargetK3" (func $isFallbackTargetK3))

  ;; pure flow: isSchedulerEventK3
  (func $isSchedulerEventK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_90_execution_queued (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_91_task_scheduled (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSchedulerEventK3" (func $isSchedulerEventK3))

  ;; pure flow: isHoldTopicK3
  (func $isHoldTopicK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_92_fungi_audit_codes (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_93_audit_categories_10 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_94_v1_trace_correlation (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_95_scheduler_as_v1 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isHoldTopicK3" (func $isHoldTopicK3))

  ;; pure flow: isHoldAuthorityKeyK3
  (func $isHoldAuthorityKeyK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_96_lease (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_97_vokLease (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_98_vokDecision (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_99_decision (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_100_grant (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_101_receipt (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_102_admission (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_103_admissionToken (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_104_capabilityToken (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_105_executor (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_106_dispatch (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_53_allow (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_107_authority (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_108_kernel (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_109_traceId (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_110_FUNGI_AUDIT (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_111_categoryTen (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isHoldAuthorityKeyK3" (func $isHoldAuthorityKeyK3))

  ;; pure flow: sensitivityRankCode
  (func $sensitivityRankCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_112_public (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLit_113_internal (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_114_confidential (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eqLit_115_restricted (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $eqLit_31_secret (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const -1)
  )
  (export "sensitivityRankCode" (func $sensitivityRankCode))

  ;; pure flow: diagnosticSeverityRankCode
  (func $diagnosticSeverityRankCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqLit_68_critical (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLit_3_error (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqLit_2_warning (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (call $eqLit_44_info (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "diagnosticSeverityRankCode" (func $diagnosticSeverityRankCode))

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

  ;; pure flow: isAsciiAlnum
  (func $isAsciiAlnum (param $p0 i32) (result i32)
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
    (i32.const 0)
  )
  (export "isAsciiAlnum" (func $isAsciiAlnum))

  ;; pure flow: isAsciiWordChar
  (func $isAsciiWordChar (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnum (local.get $p0)) (i32.const 1))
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
  (export "isAsciiWordChar" (func $isAsciiWordChar))

  ;; pure flow: isAsciiUpper
  (func $isAsciiUpper (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiUpper" (func $isAsciiUpper))

  ;; pure flow: isAsciiLowerOrDigit
  (func $isAsciiLowerOrDigit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (i32.const 0)
  )
  (export "isAsciiLowerOrDigit" (func $isAsciiLowerOrDigit))

  ;; pure flow: isAsciiWs
  (func $isAsciiWs (param $p0 i32) (result i32)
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
    (i32.const 0)
  )
  (export "isAsciiWs" (func $isAsciiWs))

  ;; pure flow: isBearerTokenByte
  (func $isBearerTokenByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnum (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 126))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 43))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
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
  (export "isBearerTokenByte" (func $isBearerTokenByte))

  ;; pure flow: orFlag
  (func $orFlag (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "orFlag" (func $orFlag))

  ;; pure flow: orAndFlag
  (func $orAndFlag (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "orAndFlag" (func $orAndFlag))

  ;; pure flow: incIfOne
  (func $incIfOne (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (local.get $p0)
  )
  (export "incIfOne" (func $incIfOne))

  ;; pure flow: matchesSkKeyAt
  (func $matchesSkKeyAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $b3 i32)
    (local $b4 i32)
    (local $b5 i32)
    (local $b6 i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 95))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isAsciiAlnum (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $b3 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))))
    (local.set $b4 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))))
    (local.set $b5 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))))
    (local.set $b6 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))))
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $b3) (i32.const 108)) (then (i32.eq (local.get $b4) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (local.get $b5) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $b6) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $b3) (i32.const 116)) (then (i32.eq (local.get $b4) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $b5) (i32.const 115))) (else (i32.const 0))) (then (i32.eq (local.get $b6) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchesSkKeyAt" (func $matchesSkKeyAt))

  ;; pure flow: advanceWsWhile
  (func $advanceWsWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $p i32)
    (local $keep i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $p (local.get $p2))
    (local.set $keep (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $p) (local.get $p1)) (then (i32.eq (local.get $keep) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $isAsciiWs (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p))))
        (local.set $p (call $incIfOne (local.get $p) (local.get $ok)))
        (local.set $keep (local.get $ok))
        (br $while_loop_0)
      )
    )
    (local.get $p)
  )
  (export "advanceWsWhile" (func $advanceWsWhile))

  ;; pure flow: countBearerTokChars
  (func $countBearerTokChars (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $p i32)
    (local $count i32)
    (local $keep i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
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
    (local.set $p (local.get $p2))
    (local.set $count (i32.const 0))
    (local.set $keep (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (if (result i32) (i32.lt_s (local.get $p) (local.get $p1)) (then (i32.lt_s (local.get $count) (i32.const 8))) (else (i32.const 0))) (then (i32.eq (local.get $keep) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $isBearerTokenByte (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p))))
        (local.set $count (call $incIfOne (local.get $count) (local.get $ok)))
        (local.set $p (call $incIfOne (local.get $p) (local.get $ok)))
        (local.set $keep (local.get $ok))
        (br $while_loop_0)
      )
    )
    (local.get $count)
  )
  (export "countBearerTokChars" (func $countBearerTokChars))

  ;; pure flow: isPrevWordChar
  (func $isPrevWordChar (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (call $isAsciiWordChar (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1))))
  )
  (export "isPrevWordChar" (func $isPrevWordChar))

  ;; pure flow: matchesBearerAt
  (func $matchesBearerAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $tokStart i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isPrevWordChar (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isAsciiWs (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $tokStart (call $advanceWsWhile (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))))
    (if (i32.ge_s (call $countBearerTokChars (local.get $p0) (local.get $p1) (local.get $tokStart)) (i32.const 8))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "matchesBearerAt" (func $matchesBearerAt))

  ;; pure flow: matchesPrivateKeyTailAt
  (func $matchesPrivateKeyTailAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 82))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 86))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 84))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 32))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 75))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 89))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchesPrivateKeyTailAt" (func $matchesPrivateKeyTailAt))

  ;; pure flow: privateKeyScanStep
  (func $privateKeyScanStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ch i32)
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
    (if (i32.eq (call $matchesPrivateKeyTailAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (local.set $ch (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (call $isAsciiUpper (local.get $ch)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $ch) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "privateKeyScanStep" (func $privateKeyScanStep))

  ;; pure flow: stepFoundFlag
  (func $stepFoundFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "stepFoundFlag" (func $stepFoundFlag))

  ;; pure flow: stepKeepFlag
  (func $stepKeepFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "stepKeepFlag" (func $stepKeepFlag))

  ;; pure flow: matchesPrivateKeyAt
  (func $matchesPrivateKeyAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $p i32)
    (local $found i32)
    (local $keep i32)
    (local $__while_fuel_0 i32)
    (local $step i32)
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
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 27)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 45))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 66))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 69))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 71))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8))) (i32.const 73))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9))) (i32.const 78))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10))) (i32.const 32))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $p (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))
    (local.set $found (i32.const 0))
    (local.set $keep (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (if (result i32) (i32.lt_s (local.get $p) (local.get $p1)) (then (i32.eq (local.get $found) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $keep) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $step (call $privateKeyScanStep (local.get $p0) (local.get $p1) (local.get $p)))
        (local.set $found (call $stepFoundFlag (local.get $step)))
        (local.set $keep (call $stepKeepFlag (local.get $step)))
        (local.set $p (call $incIfOne (local.get $p) (local.get $keep)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "matchesPrivateKeyAt" (func $matchesPrivateKeyAt))

  ;; pure flow: containsSecretPatternK3
  (func $containsSecretPatternK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $hit i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $hit (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $i) (local.get $p1)) (then (i32.eq (local.get $hit) (i32.const 0))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $hit (call $orFlag (local.get $hit) (call $matchesSkKeyAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $hit (call $orFlag (local.get $hit) (call $matchesBearerAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $hit (call $orFlag (local.get $hit) (call $matchesPrivateKeyAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $incIfOne (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $hit) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "containsSecretPatternK3" (func $containsSecretPatternK3))

  ;; pure flow: eqTok_password
  (func $eqTok_password (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_password" (func $eqTok_password))

  ;; pure flow: eqTok_passwd
  (func $eqTok_passwd (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_passwd" (func $eqTok_passwd))

  ;; pure flow: eqTok_passphrase
  (func $eqTok_passphrase (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_passphrase" (func $eqTok_passphrase))

  ;; pure flow: eqTok_secret
  (func $eqTok_secret (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_secret" (func $eqTok_secret))

  ;; pure flow: eqTok_token
  (func $eqTok_token (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_token" (func $eqTok_token))

  ;; pure flow: eqTok_credential
  (func $eqTok_credential (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_credential" (func $eqTok_credential))

  ;; pure flow: eqTok_credentials
  (func $eqTok_credentials (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_credentials" (func $eqTok_credentials))

  ;; pure flow: eqTok_authorization
  (func $eqTok_authorization (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 13))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 122))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_authorization" (func $eqTok_authorization))

  ;; pure flow: eqTok_bearer
  (func $eqTok_bearer (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_bearer" (func $eqTok_bearer))

  ;; pure flow: eqTok_cookie
  (func $eqTok_cookie (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_cookie" (func $eqTok_cookie))

  ;; pure flow: eqTok_session
  (func $eqTok_session (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_session" (func $eqTok_session))

  ;; pure flow: eqTok_refresh
  (func $eqTok_refresh (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_refresh" (func $eqTok_refresh))

  ;; pure flow: eqTok_jwt
  (func $eqTok_jwt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 106))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_jwt" (func $eqTok_jwt))

  ;; pure flow: eqTok_otp
  (func $eqTok_otp (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_otp" (func $eqTok_otp))

  ;; pure flow: eqTok_pin
  (func $eqTok_pin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_pin" (func $eqTok_pin))

  ;; pure flow: eqTok_nonce
  (func $eqTok_nonce (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_nonce" (func $eqTok_nonce))

  ;; pure flow: eqTok_csrf
  (func $eqTok_csrf (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_csrf" (func $eqTok_csrf))

  ;; pure flow: eqTok_seed
  (func $eqTok_seed (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_seed" (func $eqTok_seed))

  ;; pure flow: eqTok_count
  (func $eqTok_count (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_count" (func $eqTok_count))

  ;; pure flow: eqTok_length
  (func $eqTok_length (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_length" (func $eqTok_length))

  ;; pure flow: eqTok_present
  (func $eqTok_present (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_present" (func $eqTok_present))

  ;; pure flow: eqTok_configured
  (func $eqTok_configured (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_configured" (func $eqTok_configured))

  ;; pure flow: eqTok_exists
  (func $eqTok_exists (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_exists" (func $eqTok_exists))

  ;; pure flow: eqTok_status
  (func $eqTok_status (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_status" (func $eqTok_status))

  ;; pure flow: eqTok_api
  (func $eqTok_api (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_api" (func $eqTok_api))

  ;; pure flow: eqTok_access
  (func $eqTok_access (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_access" (func $eqTok_access))

  ;; pure flow: eqTok_private
  (func $eqTok_private (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_private" (func $eqTok_private))

  ;; pure flow: eqTok_client
  (func $eqTok_client (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_client" (func $eqTok_client))

  ;; pure flow: eqTok_signing
  (func $eqTok_signing (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_signing" (func $eqTok_signing))

  ;; pure flow: eqTok_encryption
  (func $eqTok_encryption (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_encryption" (func $eqTok_encryption))

  ;; pure flow: eqTok_master
  (func $eqTok_master (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_master" (func $eqTok_master))

  ;; pure flow: eqTok_connectionstring
  (func $eqTok_connectionstring (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 16)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 13)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 14)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 15)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_connectionstring" (func $eqTok_connectionstring))

  ;; pure flow: eqTok_connection
  (func $eqTok_connection (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 10))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_connection" (func $eqTok_connection))

  ;; pure flow: eqTok_string
  (func $eqTok_string (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_string" (func $eqTok_string))

  ;; pure flow: eqTok_key
  (func $eqTok_key (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_key" (func $eqTok_key))

  ;; pure flow: eqTok_keys
  (func $eqTok_keys (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_keys" (func $eqTok_keys))

  ;; pure flow: eqTok_name
  (func $eqTok_name (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_name" (func $eqTok_name))

  ;; pure flow: eqTok_interval
  (func $eqTok_interval (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.ne (local.get $p3) (i32.const 8))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 0)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $toLowerAscii (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "eqTok_interval" (func $eqTok_interval))

  ;; pure flow: isSensitiveFieldPartTok
  (func $isSensitiveFieldPartTok (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqTok_password (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_passwd (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_passphrase (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_secret (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_token (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_credential (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_credentials (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_authorization (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_bearer (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_cookie (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_session (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_refresh (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_jwt (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_otp (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_pin (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_nonce (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_csrf (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_seed (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSensitiveFieldPartTok" (func $isSensitiveFieldPartTok))

  ;; pure flow: isNonSecretSuffixTok
  (func $isNonSecretSuffixTok (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqTok_count (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_length (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_present (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_configured (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_exists (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_status (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isNonSecretSuffixTok" (func $isNonSecretSuffixTok))

  ;; pure flow: isKeyPrefixTok
  (func $isKeyPrefixTok (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqTok_api (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_access (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_private (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_client (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_signing (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_encryption (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $eqTok_master (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isKeyPrefixTok" (func $isKeyPrefixTok))

  ;; pure flow: isNotAsciiAlnum
  (func $isNotAsciiAlnum (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiAlnum (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isNotAsciiAlnum" (func $isNotAsciiAlnum))

  ;; pure flow: skipNonAlnum
  (func $skipNonAlnum (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $p i32)
    (local $keep i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 65536))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $p (local.get $p2))
    (local.set $keep (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $p) (local.get $p1)) (then (i32.eq (local.get $keep) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $isNotAsciiAlnum (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p))))
        (local.set $p (call $incIfOne (local.get $p) (local.get $ok)))
        (local.set $keep (local.get $ok))
        (br $while_loop_0)
      )
    )
    (local.get $p)
  )
  (export "skipNonAlnum" (func $skipNonAlnum))

  ;; pure flow: camelContinueAt
  (func $camelContinueAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ch i32)
    (local $prev i32)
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
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ch (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (call $isAsciiAlnum (local.get $ch)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $prev (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1))))
    (if (if (result i32) (i32.eq (call $isAsciiLowerOrDigit (local.get $prev)) (i32.const 1)) (then (i32.eq (call $isAsciiUpper (local.get $ch)) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "camelContinueAt" (func $camelContinueAt))

  ;; pure flow: scanCamelTokenEnd
  (func $scanCamelTokenEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $p i32)
    (local $keep i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 65536))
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
    (local.set $p (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (local.set $keep (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.lt_s (local.get $p) (local.get $p1)) (then (i32.eq (local.get $keep) (i32.const 1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $camelContinueAt (local.get $p0) (local.get $p1) (local.get $p)))
        (local.set $p (call $incIfOne (local.get $p) (local.get $ok)))
        (local.set $keep (local.get $ok))
        (br $while_loop_0)
      )
    )
    (local.get $p)
  )
  (export "scanCamelTokenEnd" (func $scanCamelTokenEnd))

  ;; pure flow: boundedDiff
  (func $boundedDiff (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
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
  (export "boundedDiff" (func $boundedDiff))

  ;; pure flow: classifyFirstTwoPair
  (func $classifyFirstTwoPair (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (call $eqTok_cookie (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (call $eqTok_refresh (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)) (i32.const 1))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.eq (call $eqTok_name (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 10))
          )
        )
        (if (if (result i32) (i32.eq (local.get $p1) (i32.const 2)) (then (i32.eq (call $eqTok_interval (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5)) (i32.const 1))) (else (i32.const 0)))
          (then
            (return (i32.const 20))
          )
        )
        (return (i32.const 0))
      )
    )
    (local.get $p1)
  )
  (export "classifyFirstTwoPair" (func $classifyFirstTwoPair))

  ;; pure flow: isAuditSensitiveFieldNameK3
  (func $isAuditSensitiveFieldNameK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $tokCount i32)
    (local $pairTag i32)
    (local $lastNonSecretSuffix i32)
    (local $hasSensitive i32)
    (local $hasConn i32)
    (local $hasStr i32)
    (local $hasKeyPrefix i32)
    (local $hasKeyWord i32)
    (local $__while_fuel_0 i32)
    (local $tokEnd i32)
    (local $tokLen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (call $skipNonAlnum (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $tokCount (i32.const 0))
    (local.set $pairTag (i32.const 0))
    (local.set $lastNonSecretSuffix (i32.const 0))
    (local.set $hasSensitive (i32.const 0))
    (local.set $hasConn (i32.const 0))
    (local.set $hasStr (i32.const 0))
    (local.set $hasKeyPrefix (i32.const 0))
    (local.set $hasKeyWord (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $tokEnd (call $scanCamelTokenEnd (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $tokLen (call $boundedDiff (local.get $tokEnd) (local.get $pos)))
        (local.set $pairTag (call $classifyFirstTwoPair (local.get $tokCount) (local.get $pairTag) (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen)))
        (local.set $lastNonSecretSuffix (call $isNonSecretSuffixTok (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen)))
        (local.set $hasSensitive (call $orFlag (local.get $hasSensitive) (call $isSensitiveFieldPartTok (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $hasConn (call $orFlag (local.get $hasConn) (call $eqTok_connection (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $hasStr (call $orFlag (local.get $hasStr) (call $eqTok_string (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $hasKeyPrefix (call $orFlag (local.get $hasKeyPrefix) (call $isKeyPrefixTok (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $hasKeyWord (call $orFlag (local.get $hasKeyWord) (call $eqTok_key (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $hasKeyWord (call $orFlag (local.get $hasKeyWord) (call $eqTok_keys (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $tokCount (call $incIfOne (local.get $tokCount) (i32.const 1)))
        (local.set $pos (call $skipNonAlnum (local.get $p0) (local.get $p1) (local.get $tokEnd)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $tokCount) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $tokCount) (i32.const 2)) (then (i32.eq (local.get $pairTag) (i32.const 10))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $tokCount) (i32.const 2)) (then (i32.eq (local.get $pairTag) (i32.const 20))) (else (i32.const 0))) (then (if (result i32) (i32.eq (local.get $p2) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 2))))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 2)) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 3)))) (then (i32.eq (local.get $lastNonSecretSuffix) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $hasSensitive) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $hasConn) (i32.const 1)) (then (i32.eq (local.get $hasStr) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $hasKeyPrefix) (i32.const 1)) (then (i32.eq (local.get $hasKeyWord) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isAuditSensitiveFieldNameK3" (func $isAuditSensitiveFieldNameK3))

  ;; pure flow: isConsoleSensitiveNameK3
  (func $isConsoleSensitiveNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $hasSecret i32)
    (local $prevWasKeyPrefix i32)
    (local $prevWasConn i32)
    (local $hasAdjKey i32)
    (local $hasAdjConnStr i32)
    (local $__while_fuel_0 i32)
    (local $tokEnd i32)
    (local $tokLen i32)
    (local $isKey i32)
    (local $isStr i32)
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
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (call $skipNonAlnum (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $hasSecret (i32.const 0))
    (local.set $prevWasKeyPrefix (i32.const 0))
    (local.set $prevWasConn (i32.const 0))
    (local.set $hasAdjKey (i32.const 0))
    (local.set $hasAdjConnStr (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $tokEnd (call $scanCamelTokenEnd (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $tokLen (call $boundedDiff (local.get $tokEnd) (local.get $pos)))
        (local.set $hasSecret (call $orFlag (local.get $hasSecret) (call $isSensitiveFieldPartTok (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $hasSecret (call $orFlag (local.get $hasSecret) (call $eqTok_connectionstring (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen))))
        (local.set $isKey (call $eqTok_key (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen)))
        (local.set $isStr (call $eqTok_string (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen)))
        (local.set $hasAdjKey (call $orAndFlag (local.get $hasAdjKey) (local.get $prevWasKeyPrefix) (local.get $isKey)))
        (local.set $hasAdjConnStr (call $orAndFlag (local.get $hasAdjConnStr) (local.get $prevWasConn) (local.get $isStr)))
        (local.set $prevWasKeyPrefix (call $isKeyPrefixTok (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen)))
        (local.set $prevWasConn (call $eqTok_connection (local.get $p0) (local.get $p1) (local.get $pos) (local.get $tokLen)))
        (local.set $pos (call $skipNonAlnum (local.get $p0) (local.get $p1) (local.get $tokEnd)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $hasSecret) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $hasAdjKey) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $hasAdjConnStr) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isConsoleSensitiveNameK3" (func $isConsoleSensitiveNameK3))

)