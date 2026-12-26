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

  ;; pure flow: byteAt
  (func $byteAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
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
    (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2))
  )
  (export "byteAt" (func $byteAt))

  ;; pure flow: watValTypeByte
  (func $watValTypeByte (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $c2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)))
        (local.set $c1 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)))
        (local.set $c2 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)))
        (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 105)) (then (i32.eq (local.get $c1) (i32.const 51))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 50))) (else (i32.const 0)))
          (then
            (return (i32.const 127))
          )
        )
        (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 105)) (then (i32.eq (local.get $c1) (i32.const 54))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 52))) (else (i32.const 0)))
          (then
            (return (i32.const 126))
          )
        )
        (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 51))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 50))) (else (i32.const 0)))
          (then
            (return (i32.const 125))
          )
        )
        (if (if (result i32) (if (result i32) (i32.eq (local.get $c0) (i32.const 102)) (then (i32.eq (local.get $c1) (i32.const 54))) (else (i32.const 0))) (then (i32.eq (local.get $c2) (i32.const 52))) (else (i32.const 0)))
          (then
            (return (i32.const 124))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 102))) (else (i32.const 0)))
          (then
            (return (i32.const 112))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 9))
      (then
        (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101)) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 120))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 114))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))) (else (i32.const 0))) (then (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 102))) (else (i32.const 0)))
          (then
            (return (i32.const 111))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "watValTypeByte" (func $watValTypeByte))

  ;; pure flow: wasmSectionIdValidK3
  (func $wasmSectionIdValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 0)) (then (i32.le_s (local.get $p0) (i32.const 12))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wasmSectionIdValidK3" (func $wasmSectionIdValidK3))

  ;; pure flow: wasmExportKindValidK3
  (func $wasmExportKindValidK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 0)) (then (i32.le_s (local.get $p0) (i32.const 3))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wasmExportKindValidK3" (func $wasmExportKindValidK3))

  ;; pure flow: wasmHeaderByte
  (func $wasmHeaderByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 115))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 109))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "wasmHeaderByte" (func $wasmHeaderByte))

  ;; pure flow: wasmHeaderValidK3
  (func $wasmHeaderValidK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p8) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 109))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p7) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wasmHeaderValidK3" (func $wasmHeaderValidK3))

  ;; pure flow: uleb128ByteCount
  (func $uleb128ByteCount (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 128))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 16384))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 2097152))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 268435456))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 5)
  )
  (export "uleb128ByteCount" (func $uleb128ByteCount))

  ;; pure flow: uleb128ByteAt
  (func $uleb128ByteAt (param $p0 i32) (param $p1 i32) (result i32)
    (local $count i32)
    (local $v i32)
    (local $step i32)
    (local $__while_fuel_0 i32)
    (local $low i32)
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
    (local.set $count (call $uleb128ByteCount (local.get $p0)))
    (if (i32.ge_s (local.get $p1) (local.get $count))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $v (local.get $p0))
    (local.set $step (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $step) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $v (i32.div_s (local.get $v) (i32.const 128)))
        (local.set $step (call $fungi_checked_add_i32 (local.get $step) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.set $low (i32.rem_s (local.get $v) (i32.const 128)))
    (if (i32.lt_s (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)) (local.get $count))
      (then
        (return (call $fungi_checked_add_i32 (local.get $low) (i32.const 128)))
      )
    )
    (local.get $low)
  )
  (export "uleb128ByteAt" (func $uleb128ByteAt))

  ;; pure flow: sleb128ByteCount
  (func $sleb128ByteCount (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const -64)) (then (i32.le_s (local.get $p0) (i32.const 63))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const -8192)) (then (i32.le_s (local.get $p0) (i32.const 8191))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const -1048576)) (then (i32.le_s (local.get $p0) (i32.const 1048575))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const -134217728)) (then (i32.le_s (local.get $p0) (i32.const 134217727))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 5)
  )
  (export "sleb128ByteCount" (func $sleb128ByteCount))

  ;; pure flow: slebStepLow7
  (func $slebStepLow7 (param $p0 i32) (result i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $rem (i32.rem_s (local.get $p0) (i32.const 128)))
    (if (i32.lt_s (local.get $rem) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $rem) (i32.const 128)))
      )
    )
    (local.get $rem)
  )
  (export "slebStepLow7" (func $slebStepLow7))

  ;; pure flow: slebStepNext
  (func $slebStepNext (param $p0 i32) (result i32)
    (local $rem i32)
    (local $q i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $rem (i32.rem_s (local.get $p0) (i32.const 128)))
    (local.set $q (i32.div_s (local.get $p0) (i32.const 128)))
    (if (i32.lt_s (local.get $rem) (i32.const 0))
      (then
        (return (call $fungi_checked_sub_i32 (local.get $q) (i32.const 1)))
      )
    )
    (local.get $q)
  )
  (export "slebStepNext" (func $slebStepNext))

  ;; pure flow: sleb128ByteAt
  (func $sleb128ByteAt (param $p0 i32) (param $p1 i32) (result i32)
    (local $count i32)
    (local $v i32)
    (local $step i32)
    (local $__while_fuel_0 i32)
    (local $low i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $count (call $sleb128ByteCount (local.get $p0)))
    (if (i32.ge_s (local.get $p1) (local.get $count))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $v (local.get $p0))
    (local.set $step (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $step) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $v (call $slebStepNext (local.get $v)))
        (local.set $step (call $fungi_checked_add_i32 (local.get $step) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (local.set $low (call $slebStepLow7 (local.get $v)))
    (if (i32.lt_s (local.get $low) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $low) (i32.const 127))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)) (local.get $count))
      (then
        (return (call $fungi_checked_add_i32 (local.get $low) (i32.const 128)))
      )
    )
    (local.get $low)
  )
  (export "sleb128ByteAt" (func $sleb128ByteAt))

  ;; pure flow: decodeUlebValue
  (func $decodeUlebValue (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $v1 i32)
    (local $b2 i32)
    (local $v2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b0 (call $byteAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $b0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b0) (i32.const 128))
      (then
        (return (local.get $b0))
      )
    )
    (if (i32.ge_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b1 (call $byteAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
    (if (i32.lt_s (local.get $b1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b1) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $v1 (call $fungi_checked_add_i32 (call $fungi_checked_sub_i32 (local.get $b0) (i32.const 128)) (call $fungi_checked_mul_i32 (i32.rem_s (local.get $b1) (i32.const 128)) (i32.const 128))))
    (if (i32.lt_s (local.get $b1) (i32.const 128))
      (then
        (return (local.get $v1))
      )
    )
    (if (i32.ge_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b2 (call $byteAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
    (if (i32.lt_s (local.get $b2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $b2) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b2) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $v2 (call $fungi_checked_add_i32 (local.get $v1) (call $fungi_checked_mul_i32 (local.get $b2) (i32.const 16384))))
    (if (i32.gt_s (local.get $v2) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $v2)
  )
  (export "decodeUlebValue" (func $decodeUlebValue))

  ;; pure flow: decodeUlebLen
  (func $decodeUlebLen (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $b2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b0 (call $byteAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $b0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b0) (i32.const 128))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b1 (call $byteAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
    (if (i32.lt_s (local.get $b1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $b1) (i32.const 128))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ge_s (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $b2 (call $byteAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
    (if (i32.lt_s (local.get $b2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $b2) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $b2) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 3)
  )
  (export "decodeUlebLen" (func $decodeUlebLen))

  ;; pure flow: wasmSectionOrderRank
  (func $wasmSectionOrderRank (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 1)) (then (i32.le_s (local.get $p0) (i32.const 9))) (else (i32.const 0)))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const -1)
  )
  (export "wasmSectionOrderRank" (func $wasmSectionOrderRank))

  ;; pure flow: stepWasmSectionNextPos
  (func $stepWasmSectionNextPos (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $secId i32)
    (local $rank i32)
    (local $lenStart i32)
    (local $lebLen i32)
    (local $payloadLen i32)
    (local $nextPos i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $secId (call $byteAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $secId) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $rank (call $wasmSectionOrderRank (local.get $secId)))
    (if (i32.lt_s (local.get $rank) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.gt_s (local.get $rank) (i32.const 0)) (then (i32.le_s (local.get $rank) (local.get $p3))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lenStart (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (local.set $lebLen (call $decodeUlebLen (local.get $p0) (local.get $p1) (local.get $lenStart)))
    (if (i32.lt_s (local.get $lebLen) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $lebLen) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $payloadLen (call $decodeUlebValue (local.get $p0) (local.get $p1) (local.get $lenStart)))
    (if (i32.lt_s (local.get $payloadLen) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $payloadLen) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $nextPos (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (local.get $lenStart) (local.get $lebLen)) (local.get $payloadLen)))
    (if (i32.gt_s (local.get $nextPos) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $nextPos)
  )
  (export "stepWasmSectionNextPos" (func $stepWasmSectionNextPos))

  ;; pure flow: stepWasmSectionRank
  (func $stepWasmSectionRank (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $secId i32)
    (local $rank i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $secId (call $byteAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (local.set $rank (call $wasmSectionOrderRank (local.get $secId)))
    (if (i32.gt_s (local.get $rank) (i32.const 0))
      (then
        (return (local.get $rank))
      )
    )
    (local.get $p3)
  )
  (export "stepWasmSectionRank" (func $stepWasmSectionRank))

  ;; pure flow: validateWasmBinaryStructureK3
  (func $validateWasmBinaryStructureK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $hv i32)
    (local $pos i32)
    (local $lastRank i32)
    (local $__while_fuel_0 i32)
    (local $nextRank i32)
    (local $nextPos i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.lt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $hv (call $wasmHeaderValidK3 (call $byteAt (local.get $p0) (local.get $p1) (i32.const 0)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 1)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 2)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 3)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 4)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 5)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 6)) (call $byteAt (local.get $p0) (local.get $p1) (i32.const 7)) (local.get $p1)))
    (if (i32.ne (local.get $hv) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 8))
    (local.set $lastRank (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (i32.ge_s (local.get $pos) (i32.const 0)) (then (i32.lt_s (local.get $pos) (local.get $p1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $nextRank (call $stepWasmSectionRank (local.get $p0) (local.get $p1) (local.get $pos) (local.get $lastRank)))
        (local.set $nextPos (call $stepWasmSectionNextPos (local.get $p0) (local.get $p1) (local.get $pos) (local.get $lastRank)))
        (local.set $lastRank (local.get $nextRank))
        (local.set $pos (local.get $nextPos))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $pos) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "validateWasmBinaryStructureK3" (func $validateWasmBinaryStructureK3))

  ;; pure flow: readImportCountAtSection
  (func $readImportCountAtSection (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $secId i32)
    (local $lenStart i32)
    (local $lebLen i32)
    (local $payloadLen i32)
    (local $cnt i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65536))
      (then
        (return (i32.const -2))
      )
    )
    (local.set $secId (call $byteAt (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.ne (local.get $secId) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lenStart (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
    (local.set $lebLen (call $decodeUlebLen (local.get $p0) (local.get $p1) (local.get $lenStart)))
    (if (i32.lt_s (local.get $lebLen) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.gt_s (local.get $lebLen) (i32.const 3))
      (then
        (return (i32.const -2))
      )
    )
    (local.set $payloadLen (call $decodeUlebValue (local.get $p0) (local.get $p1) (local.get $lenStart)))
    (if (i32.le_s (local.get $payloadLen) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (local.set $cnt (call $decodeUlebValue (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $lenStart) (local.get $lebLen))))
    (if (i32.lt_s (local.get $cnt) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (local.get $cnt)
  )
  (export "readImportCountAtSection" (func $readImportCountAtSection))

  ;; pure flow: countWasmImports
  (func $countWasmImports (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $validateWasmBinaryStructureK3 (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (i32.const 8))
    (local.set $found (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.eqz (if (result i32) (if (result i32) (i32.ge_s (local.get $pos) (i32.const 0)) (then (i32.lt_s (local.get $pos) (local.get $p1))) (else (i32.const 0))) (then (i32.eq (local.get $found) (i32.const -1))) (else (i32.const 0)))))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $readImportCountAtSection (local.get $p0) (local.get $p1) (local.get $pos)))
        (local.set $pos (call $stepWasmSectionNextPos (local.get $p0) (local.get $p1) (local.get $pos) (i32.const 0)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const -2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $found) (i32.const 0))
      (then
        (return (local.get $found))
      )
    )
    (i32.const 0)
  )
  (export "countWasmImports" (func $countWasmImports))

  ;; pure flow: isWatIdentChar
  (func $isWatIdentChar (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 36))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWatIdentChar" (func $isWatIdentChar))

)