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

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "conditionVerdictK3" (func $conditionVerdictK3))

  ;; pure flow: incBounded
  (func $incBounded (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "incBounded" (func $incBounded))

  ;; pure flow: sliceBoundsK3
  (func $sliceBoundsK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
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
    (i32.const 1)
  )
  (export "sliceBoundsK3" (func $sliceBoundsK3))

  ;; pure flow: isSafeLabelByte
  (func $isSafeLabelByte (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 58))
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
  (export "isSafeLabelByte" (func $isSafeLabelByte))

  ;; pure flow: safeLabelStep
  (func $safeLabelStep (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isSafeLabelByte (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "safeLabelStep" (func $safeLabelStep))

  ;; pure flow: safeLabelK3
  (func $safeLabelK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.gt_s (local.get $p1) (i32.const 80))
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
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $safeLabelStep (local.get $ok) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "safeLabelK3" (func $safeLabelK3))

  ;; pure flow: isFamilySeparatorByte
  (func $isFamilySeparatorByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 40))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isFamilySeparatorByte" (func $isFamilySeparatorByte))

  ;; pure flow: markCut
  (func $markCut (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (call $isFamilySeparatorByte (local.get $p1)) (i32.const 1))
      (then
        (return (local.get $p2))
      )
    )
    (i32.const -1)
  )
  (export "markCut" (func $markCut))

  ;; pure flow: familyCutByte
  (func $familyCutByte (param $p0 i32) (param $p1 i32) (result i32)
    (local $found i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (local.set $found (i32.const -1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $found (call $markCut (local.get $found) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)) (local.get $i)))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "familyCutByte" (func $familyCutByte))

  ;; pure flow: isLabelEscapeDropByte
  (func $isLabelEscapeDropByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLabelEscapeDropByte" (func $isLabelEscapeDropByte))

  ;; pure flow: literalEqK3
  (func $literalEqK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "literalEqK3" (func $literalEqK3))

  ;; pure flow: literalLength
  (func $literalLength (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const -1)
  )
  (export "literalLength" (func $literalLength))

  ;; pure flow: litMetrics
  (func $litMetrics (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 47))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 109))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 105))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 115))
      )
    )
    (i32.const -1)
  )
  (export "litMetrics" (func $litMetrics))

  ;; pure flow: litHealthz
  (func $litHealthz (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 47))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 104))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 104))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 122))
      )
    )
    (i32.const -1)
  )
  (export "litHealthz" (func $litHealthz))

  ;; pure flow: litReadyz
  (func $litReadyz (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 47))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 100))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 121))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 122))
      )
    )
    (i32.const -1)
  )
  (export "litReadyz" (func $litReadyz))

  ;; pure flow: litGet
  (func $litGet (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 71))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 69))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 84))
      )
    )
    (i32.const -1)
  )
  (export "litGet" (func $litGet))

  ;; pure flow: literalByteAt
  (func $literalByteAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $litMetrics (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $litHealthz (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $litReadyz (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $litGet (local.get $p1)))
      )
    )
    (i32.const -1)
  )
  (export "literalByteAt" (func $literalByteAt))

  ;; pure flow: literalByteStep
  (func $literalByteStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "literalByteStep" (func $literalByteStep))

  ;; pure flow: scanLiteralMatch
  (func $scanLiteralMatch (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (call $literalLength (local.get $p2)))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $literalByteStep (local.get $ok) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)) (call $literalByteAt (local.get $p2) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "scanLiteralMatch" (func $scanLiteralMatch))

  ;; pure flow: literalEqualsK3
  (func $literalEqualsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $bounds i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (call $literalLength (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $bounds (call $sliceBoundsK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $bounds) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $bounds) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (call $literalEqK3 (call $scanLiteralMatch (local.get $p0) (local.get $p1) (local.get $p2)))
  )
  (export "literalEqualsK3" (func $literalEqualsK3))

)