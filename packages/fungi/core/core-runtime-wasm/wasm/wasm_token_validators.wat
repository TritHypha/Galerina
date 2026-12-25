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

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_slice_eq_bytes_k3 (param $a_base i32) (param $a_len i32) (param $b_base i32) (param $b_len i32) (result i32)
    (local $i i32) (local $diff i32)
    ;; Constant-time closed K3 byte-slice equality: +1 ALLOW (equal & in bounds), -1 DENY (unequal or OOB/negative)
    (if (i32.lt_s (local.get $a_base) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $a_len) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $b_base) (i32.const 0)) (then (return (i32.const -1))))
    (if (i32.lt_s (local.get $b_len) (i32.const 0)) (then (return (i32.const -1))))
    (if (i64.gt_u (i64.add (i64.extend_i32_u (local.get $a_base)) (i64.extend_i32_u (local.get $a_len))) (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16))) (then (return (i32.const -1))))
    (if (i64.gt_u (i64.add (i64.extend_i32_u (local.get $b_base)) (i64.extend_i32_u (local.get $b_len))) (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16))) (then (return (i32.const -1))))
    (if (i32.ne (local.get $a_len) (local.get $b_len)) (then (return (i32.const -1))))
    (block $done (loop $lp
      (br_if $done (i32.ge_s (local.get $i) (local.get $a_len)))
      (local.set $diff (i32.or (local.get $diff) (i32.xor (i32.load8_u (i32.add (local.get $a_base) (local.get $i))) (i32.load8_u (i32.add (local.get $b_base) (local.get $i))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $lp)))
    (if (i32.ne (local.get $diff) (i32.const 0)) (then (return (i32.const -1))))
    (i32.const 1))

  ;; pure flow: combineAllOk
  (func $combineAllOk (param $p0 i32) (param $p1 i32) (result i32)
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
    (i32.const 1)
  )
  (export "combineAllOk" (func $combineAllOk))

  ;; pure flow: isDigitByte
  (func $isDigitByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDigitByte" (func $isDigitByte))

  ;; pure flow: isLowerHexByte
  (func $isLowerHexByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDigitByte (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 102))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isLowerHexByte" (func $isLowerHexByte))

  ;; pure flow: isSha256HexK3
  (func $isSha256HexK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (i32.const 64)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $ok (call $combineAllOk (local.get $ok) (call $isLowerHexByte (local.get $b))))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "isSha256HexK3" (func $isSha256HexK3))

  ;; pure flow: isWasmMagicHeaderK3
  (func $isWasmMagicHeaderK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 109))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "isWasmMagicHeaderK3" (func $isWasmMagicHeaderK3))

  ;; pure flow: nextDecimalState
  (func $nextDecimalState (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 45))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 48))
          (then
            (return (i32.const 2))
          )
        )
        (if (if (result i32) (i32.ge_s (local.get $p1) (i32.const 49)) (then (i32.le_s (local.get $p1) (i32.const 57))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 48))
          (then
            (return (i32.const 2))
          )
        )
        (if (if (result i32) (i32.ge_s (local.get $p1) (i32.const 49)) (then (i32.le_s (local.get $p1) (i32.const 57))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 46))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 46))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (call $isDigitByte (local.get $p1)) (i32.const 1))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "nextDecimalState" (func $nextDecimalState))

  ;; pure flow: isCanonicalDecimalBytesK3
  (func $isCanonicalDecimalBytesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $state i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    (local $b i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $state (i32.const 0))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $b (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $state (call $nextDecimalState (local.get $state) (local.get $b)))
        (local.set $i (call $fungi_checked_add_i32 (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $state) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $state) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $state) (i32.const 5))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isCanonicalDecimalBytesK3" (func $isCanonicalDecimalBytesK3))

  ;; pure flow: runnerProfileCode
  (func $runnerProfileCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 118))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 114))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 116))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 102))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 105))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 100))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "runnerProfileCode" (func $runnerProfileCode))

  ;; pure flow: roundModeCode
  (func $roundModeCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $b2 i32)
    (local $b3 i32)
    (local $b4 i32)
    (local $b5 i32)
    (local $b6 i32)
    (local $b7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 117)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 112))) (else (i32.const 0)))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 100)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 110))) (else (i32.const 0)))
          (then
            (return (i32.const 5))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))) (else (i32.const 0)))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 6))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 104)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 102))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 85))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 112))) (else (i32.const 0)))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 99)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 103))) (else (i32.const 0)))
          (then
            (return (i32.const 6))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 8))
      (then
        (local.set $b0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)))
        (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)))
        (local.set $b2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)))
        (local.set $b3 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)))
        (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (local.get $b0) (i32.const 104)) (then (i32.const 1)) (else (i32.ne (local.get $b1) (i32.const 97)))) (then (i32.const 1)) (else (i32.ne (local.get $b2) (i32.const 108)))) (then (i32.const 1)) (else (i32.ne (local.get $b3) (i32.const 102))))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $b4 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)))
        (local.set $b5 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)))
        (local.set $b6 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)))
        (local.set $b7 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)))
        (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $b4) (i32.const 69)) (then (i32.eq (local.get $b5) (i32.const 118))) (else (i32.const 0))) (then (i32.eq (local.get $b6) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (local.get $b7) (i32.const 110))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $b4) (i32.const 68)) (then (i32.eq (local.get $b5) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (local.get $b6) (i32.const 119))) (else (i32.const 0))) (then (i32.eq (local.get $b7) (i32.const 110))) (else (i32.const 0)))
          (then
            (return (i32.const 3))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "roundModeCode" (func $roundModeCode))

  ;; pure flow: currencyMinorUnitsCode
  (func $currencyMinorUnitsCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (local.set $c0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)))
    (local.set $c1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)))
    (local.set $c2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)))
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 74)) (then (i32.eq (local.get $c1) (i32.const 80))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 89))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 71)) (then (i32.eq (local.get $c1) (i32.const 66))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 80))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 69)) (then (i32.eq (local.get $c1) (i32.const 85))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 82))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 85)) (then (i32.eq (local.get $c1) (i32.const 83))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 68))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 67)) (then (i32.eq (local.get $c1) (i32.const 72))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 70))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 67)) (then (i32.eq (local.get $c1) (i32.const 65))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 68))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 65)) (then (i32.eq (local.get $c1) (i32.const 85))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 68))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 78)) (then (i32.eq (local.get $c1) (i32.const 90))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 68))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 83)) (then (i32.eq (local.get $c1) (i32.const 71))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 68))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 72)) (then (i32.eq (local.get $c1) (i32.const 75))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 68))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "currencyMinorUnitsCode" (func $currencyMinorUnitsCode))

  ;; pure flow: isEffectGrantNameK3
  (func $isEffectGrantNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p1) (i32.const 9)) (then (i32.ne (local.get $p1) (i32.const 11))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 105))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 108)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 111))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 103))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 119)) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 105))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 101))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isEffectGrantNameK3" (func $isEffectGrantNameK3))

  ;; pure flow: bytesEqualK3
  (func $bytesEqualK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $fungi_slice_eq_bytes_k3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3))
  )
  (export "bytesEqualK3" (func $bytesEqualK3))

)