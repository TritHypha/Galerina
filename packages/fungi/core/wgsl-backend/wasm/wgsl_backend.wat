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

  ;; pure flow: wgAndK3
  (func $wgAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wgAndK3" (func $wgAndK3))

  ;; pure flow: wgRangeK3
  (func $wgRangeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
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
  (export "wgRangeK3" (func $wgRangeK3))

  ;; pure flow: wgSameK3
  (func $wgSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wgSameK3" (func $wgSameK3))

  ;; pure flow: wgReferenceK3
  (func $wgReferenceK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 12))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wgReferenceK3" (func $wgReferenceK3))

  ;; pure flow: wgNodeK3
  (func $wgNodeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 11))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 11))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (call $wgSameK3 (local.get $p2) (local.get $p5))
  )
  (export "wgNodeK3" (func $wgNodeK3))

  ;; pure flow: wgCustodyK3
  (func $wgCustodyK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p1))
      )
      (else
    (return (i32.const -1))
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wgCustodyK3" (func $wgCustodyK3))

  ;; pure flow: wgGenerationK3
  (func $wgGenerationK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (call $wgSameK3 (local.get $p0) (local.get $p1))
  )
  (export "wgGenerationK3" (func $wgGenerationK3))

  ;; pure flow: wgPurityK3
  (func $wgPurityK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "wgPurityK3" (func $wgPurityK3))

  ;; pure flow: wgMatrixSizeK3
  (func $wgMatrixSizeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $product i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $product (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (call $wgSameK3 (local.get $product) (local.get $p2))
  )
  (export "wgMatrixSizeK3" (func $wgMatrixSizeK3))

  ;; pure flow: wgMatrixOpsK3
  (func $wgMatrixOpsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $product i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1048576))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $product (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (call $wgSameK3 (local.get $product) (local.get $p2))
  )
  (export "wgMatrixOpsK3" (func $wgMatrixOpsK3))

  ;; pure flow: wgBytesK3
  (func $wgBytesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $size i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2097152))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $size (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 4)))
    (call $wgSameK3 (local.get $size) (local.get $p1))
  )
  (export "wgBytesK3" (func $wgBytesK3))

  ;; pure flow: wgAddBytesK3
  (func $wgAddBytesK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $sum i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 41943040))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 41943040))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $sum (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $sum) (i32.const 41943040))
      (then
        (return (i32.const -1))
      )
    )
    (call $wgSameK3 (local.get $sum) (local.get $p2))
  )
  (export "wgAddBytesK3" (func $wgAddBytesK3))

  ;; pure flow: wgDispatchK3
  (func $wgDispatchK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $capacity i32)
    (local $previous i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2097152))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $capacity (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 64)))
    (if (i32.lt_s (local.get $capacity) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $previous (call $fungi_checked_sub_i32 (local.get $capacity) (i32.const 64)))
    (if (i32.ge_s (local.get $previous) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wgDispatchK3" (func $wgDispatchK3))

  ;; pure flow: wgBindingK3
  (func $wgBindingK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $last i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $last (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
    (if (i32.eq (local.get $p0) (local.get $last))
      (then
        (return (call $wgSameK3 (i32.const 1) (local.get $p3)))
      )
    )
    (call $wgSameK3 (i32.const 0) (local.get $p3))
  )
  (export "wgBindingK3" (func $wgBindingK3))

  ;; pure flow: wgParallelWorkK3
  (func $wgParallelWorkK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $lower i32)
    (local $remainder i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2097152))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2097))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1000))
      (then
        (return (call $wgSameK3 (i32.const 1) (local.get $p1)))
      )
    )
    (local.set $lower (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 1000)))
    (if (i32.gt_s (local.get $lower) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $remainder (call $fungi_checked_sub_i32 (local.get $p0) (local.get $lower)))
    (if (i32.ge_s (local.get $remainder) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wgParallelWorkK3" (func $wgParallelWorkK3))

  ;; pure flow: wgMatrixWorkK3
  (func $wgMatrixWorkK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $lower i32)
    (local $remainder i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1073741824))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2147483))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 500))
      (then
        (return (call $wgSameK3 (i32.const 1) (local.get $p1)))
      )
    )
    (local.set $lower (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 500)))
    (if (i32.gt_s (local.get $lower) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $remainder (call $fungi_checked_sub_i32 (local.get $p0) (local.get $lower)))
    (if (i32.ge_s (local.get $remainder) (i32.const 500))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wgMatrixWorkK3" (func $wgMatrixWorkK3))

  ;; pure flow: wgPlanK3
  (func $wgPlanK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 41943040))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 41943040))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wgPlanK3" (func $wgPlanK3))

  ;; pure flow: wgRouteK3
  (func $wgRouteK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (call $wgSameK3 (i32.const 0) (local.get $p2)))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $wgSameK3 (i32.const 1) (local.get $p2)))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (call $wgSameK3 (i32.const 2) (local.get $p2)))
          )
          (else
        (return (i32.const -1))
          )
        )
          )
        )
          )
        )
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const -10))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -11))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.gt_s (local.get $p1) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $wgSameK3 (i32.const 0) (local.get $p2)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wgRouteK3" (func $wgRouteK3))

  ;; pure flow: wgDecodeK3
  (func $wgDecodeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $wgSameK3 (i32.const 1) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (call $wgSameK3 (i32.const 0) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (call $wgSameK3 (i32.const -1) (local.get $p2)))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $wgSameK3 (i32.const 1) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -128))
          (then
            (return (call $wgSameK3 (i32.const 0) (local.get $p2)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (call $wgSameK3 (i32.const -1) (local.get $p2)))
          )
        )
        (return (i32.const -1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wgDecodeK3" (func $wgDecodeK3))

  ;; pure flow: wgStepK3
  (func $wgStepK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (return (call $wgSameK3 (local.get $p1) (local.get $p3)))
          )
        )
        (return (call $wgSameK3 (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (call $wgSameK3 (local.get $p1) (local.get $p3)))
          )
        )
        (return (call $wgSameK3 (local.get $p2) (local.get $p3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.ne (local.get $p2) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (call $wgSameK3 (i32.const -1) (local.get $p3)))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -1))
          (then
            (return (call $wgSameK3 (i32.const 1) (local.get $p3)))
          )
        )
        (return (call $wgSameK3 (i32.const 0) (local.get $p3)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "wgStepK3" (func $wgStepK3))

  ;; pure flow: wgMatrixStepK3
  (func $wgMatrixStepK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $product i32)
    (local $sum i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 255))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -66585600))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 66585600))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $product (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (local.set $sum (call $fungi_checked_add_i32 (local.get $p2) (local.get $product)))
    (if (i32.lt_s (local.get $sum) (i32.const -66585600))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $sum) (i32.const 66585600))
      (then
        (return (i32.const -1))
      )
    )
    (call $wgSameK3 (local.get $sum) (local.get $p3))
  )
  (export "wgMatrixStepK3" (func $wgMatrixStepK3))

  ;; pure flow: wgCoverageK3
  (func $wgCoverageK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2097152))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wgCoverageK3" (func $wgCoverageK3))

  ;; pure flow: wgActiveK3
  (func $wgActiveK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wgActiveK3" (func $wgActiveK3))

  ;; pure flow: wgAdmitK3
  (func $wgAdmitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $wgAndK3 (local.get $p0) (call $wgAndK3 (local.get $p1) (call $wgAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "wgAdmitK3" (func $wgAdmitK3))

  ;; pure flow: wgExitK3
  (func $wgExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "wgExitK3" (func $wgExitK3))

)