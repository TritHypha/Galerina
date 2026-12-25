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

  ;; pure flow: literalBoundsK3
  (func $literalBoundsK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (i32.const 1)
  )
  (export "literalBoundsK3" (func $literalBoundsK3))

  ;; pure flow: literalLength
  (func $literalLength (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 13))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 14))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 18))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const -1)
  )
  (export "literalLength" (func $literalLength))

  ;; pure flow: litGguf
  (func $litGguf (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 103))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 103))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 102))
      )
    )
    (i32.const -1)
  )
  (export "litGguf" (func $litGguf))

  ;; pure flow: litTernaryAi
  (func $litTernaryAi (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 121))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 95))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 105))
      )
    )
    (i32.const -1)
  )
  (export "litTernaryAi" (func $litTernaryAi))

  ;; pure flow: litTernaryWeights
  (func $litTernaryWeights (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 121))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 95))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 98))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 49))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 95))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 53))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 56))
      )
    )
    (i32.const -1)
  )
  (export "litTernaryWeights" (func $litTernaryWeights))

  ;; pure flow: litAuto
  (func $litAuto (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 111))
      )
    )
    (i32.const -1)
  )
  (export "litAuto" (func $litAuto))

  ;; pure flow: litRemoteRuntime
  (func $litRemoteRuntime (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 109))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 111))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 45))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 105))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 109))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 101))
      )
    )
    (i32.const -1)
  )
  (export "litRemoteRuntime" (func $litRemoteRuntime))

  ;; pure flow: litPlanDashOnly
  (func $litPlanDashOnly (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 112))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 45))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 111))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 121))
      )
    )
    (i32.const -1)
  )
  (export "litPlanDashOnly" (func $litPlanDashOnly))

  ;; pure flow: litPlanUnderscoreOnly
  (func $litPlanUnderscoreOnly (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 112))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 95))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 111))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 121))
      )
    )
    (i32.const -1)
  )
  (export "litPlanUnderscoreOnly" (func $litPlanUnderscoreOnly))

  ;; pure flow: litReportExplanation
  (func $litReportExplanation (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 112))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 111))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 45))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 120))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 112))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 14))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 15))
      (then
        (return (i32.const 105))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 111))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 17))
      (then
        (return (i32.const 110))
      )
    )
    (i32.const -1)
  )
  (export "litReportExplanation" (func $litReportExplanation))

  ;; pure flow: litDenied
  (func $litDenied (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 100))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 105))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 100))
      )
    )
    (i32.const -1)
  )
  (export "litDenied" (func $litDenied))

  ;; pure flow: litUntrusted
  (func $litUntrusted (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 115))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 100))
      )
    )
    (i32.const -1)
  )
  (export "litUntrusted" (func $litUntrusted))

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
        (return (call $litGguf (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $litTernaryAi (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $litTernaryWeights (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $litAuto (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (call $litRemoteRuntime (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (call $litPlanDashOnly (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (call $litPlanUnderscoreOnly (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (call $litReportExplanation (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (call $litDenied (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (call $litUntrusted (local.get $p1)))
      )
    )
    (i32.const -1)
  )
  (export "literalByteAt" (func $literalByteAt))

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
    (local.set $bounds (call $literalBoundsK3 (local.get $p0) (local.get $p1)))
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

  ;; pure flow: asciiLowerByte
  (func $asciiLowerByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 65))
      (then
        (return (i32.const 97))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 66))
      (then
        (return (i32.const 98))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 67))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 68))
      (then
        (return (i32.const 100))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 69))
      (then
        (return (i32.const 101))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 70))
      (then
        (return (i32.const 102))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 71))
      (then
        (return (i32.const 103))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 72))
      (then
        (return (i32.const 104))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 73))
      (then
        (return (i32.const 105))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 74))
      (then
        (return (i32.const 106))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 75))
      (then
        (return (i32.const 107))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 76))
      (then
        (return (i32.const 108))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 77))
      (then
        (return (i32.const 109))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 78))
      (then
        (return (i32.const 110))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 79))
      (then
        (return (i32.const 111))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 80))
      (then
        (return (i32.const 112))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 81))
      (then
        (return (i32.const 113))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 82))
      (then
        (return (i32.const 114))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 83))
      (then
        (return (i32.const 115))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 84))
      (then
        (return (i32.const 116))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 85))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 86))
      (then
        (return (i32.const 118))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 87))
      (then
        (return (i32.const 119))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 88))
      (then
        (return (i32.const 120))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 89))
      (then
        (return (i32.const 121))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 90))
      (then
        (return (i32.const 122))
      )
    )
    (local.get $p0)
  )
  (export "asciiLowerByte" (func $asciiLowerByte))

  ;; pure flow: suffixByte
  (func $suffixByte (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 46))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 103))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 103))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 117))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 102))
      )
    )
    (i32.const -1)
  )
  (export "suffixByte" (func $suffixByte))

  ;; pure flow: suffixByteStep
  (func $suffixByteStep (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.ne (call $asciiLowerByte (local.get $p1)) (local.get $p2))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "suffixByteStep" (func $suffixByteStep))

  ;; pure flow: scanGgufSuffix
  (func $scanGgufSuffix (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ok (i32.const 1))
    (local.set $i (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (i32.const 5)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $suffixByteStep (local.get $ok) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 5)) (local.get $i))) (call $suffixByte (local.get $i)) (local.get $p2)))
        (local.set $i (call $incBounded (local.get $i) (i32.const 5)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "scanGgufSuffix" (func $scanGgufSuffix))

  ;; pure flow: endsWithGgufK3
  (func $endsWithGgufK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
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
    (if (i32.lt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $literalEqK3 (call $scanGgufSuffix (local.get $p0) (local.get $p1) (i32.const 0))))
      )
    )
    (call $literalEqK3 (call $scanGgufSuffix (local.get $p0) (local.get $p1) (i32.const 1)))
  )
  (export "endsWithGgufK3" (func $endsWithGgufK3))

  ;; pure flow: bytesEqualVerdictK3
  (func $bytesEqualVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $ok i32)
    (local $i i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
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
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p2) (local.get $p3) (i32.const 0) (i32.const 1)) (i32.const 1))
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
        (local.set $ok (call $literalByteStep (local.get $ok) (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $i)) (call $fungi_slice_read_u8 (local.get $p2) (local.get $p3) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $p1)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "bytesEqualVerdictK3" (func $bytesEqualVerdictK3))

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

  ;; pure flow: compareUtf16Window
  (func $compareUtf16Window (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $units i32)
    (local $i i32)
    (local $verdict i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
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
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $fungi_slice_in_bounds_k3 (local.get $p2) (local.get $p3) (i32.const 0) (i32.const 1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $units (i32.div_s (local.get $p1) (i32.const 2)))
    (local.set $i (i32.const 0))
    (local.set $verdict (i32.const 2))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $units)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $verdict (call $utf16Step (local.get $verdict) (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (call $unitAt (local.get $p2) (local.get $p3) (local.get $i))))
        (local.set $i (call $incBounded (local.get $i) (local.get $units)))
        (br $while_loop_0)
      )
    )
    (local.get $verdict)
  )
  (export "compareUtf16Window" (func $compareUtf16Window))

  ;; pure flow: utf16Step
  (func $utf16Step (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "utf16Step" (func $utf16Step))

  ;; pure flow: finishUtf16Order
  (func $finishUtf16Order (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "finishUtf16Order" (func $finishUtf16Order))

)