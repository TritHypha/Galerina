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

  ;; pure flow: kbGraphAdmissionK3
  (func $kbGraphAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "kbGraphAdmissionK3" (func $kbGraphAdmissionK3))

  ;; pure flow: classifyEdgeOutcome
  (func $classifyEdgeOutcome (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 2)
  )
  (export "classifyEdgeOutcome" (func $classifyEdgeOutcome))

  ;; pure flow: classifyOrphanOutcome
  (func $classifyOrphanOutcome (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "classifyOrphanOutcome" (func $classifyOrphanOutcome))

  ;; pure flow: cliHasOutputsK3
  (func $cliHasOutputsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "cliHasOutputsK3" (func $cliHasOutputsK3))

  ;; pure flow: pluralSuffixFlag
  (func $pluralSuffixFlag (param $p0 i32) (param $p1 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.eq (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "pluralSuffixFlag" (func $pluralSuffixFlag))

  ;; pure flow: isDocStaleK3
  (func $isDocStaleK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isDocStaleK3" (func $isDocStaleK3))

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
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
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

  ;; pure flow: isSlashCu
  (func $isSlashCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSlashCu" (func $isSlashCu))

  ;; pure flow: eqAt
  (func $eqAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3))) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqAt" (func $eqAt))

  ;; pure flow: isRdAbsorbedAt
  (func $isRdAbsorbedAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 98)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 9) (i32.const 98)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 10) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 11) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 12)))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isRdAbsorbedAt" (func $isRdAbsorbedAt))

  ;; pure flow: isDefPubPart1
  (func $isDefPubPart1 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 102)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 118)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 9) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 10) (i32.const 45)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDefPubPart1" (func $isDefPubPart1))

  ;; pure flow: isDefPubAt
  (func $isDefPubAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isDefPubPart1 (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 11) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 12) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 13) (i32.const 98)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 14) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 15) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 16) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 17) (i32.const 97)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 18) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 19) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 20) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 21) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 22) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 23)))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDefPubAt" (func $isDefPubAt))

  ;; pure flow: isRawAt
  (func $isRawAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isRdAbsorbedAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDefPubAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isRawAt" (func $isRawAt))

  ;; pure flow: latchBit
  (func $latchBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (local.get $p0)
  )
  (export "latchBit" (func $latchBit))

  ;; pure flow: nextSearchIdx
  (func $nextSearchIdx (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108865))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "nextSearchIdx" (func $nextSearchIdx))

  ;; pure flow: isRawDocPathK3
  (func $isRawDocPathK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $found (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $isRawAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $found (call $latchBit (local.get $found) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isRawDocPathK3" (func $isRawDocPathK3))

  ;; pure flow: layerCode
  (func $layerCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $c6 i32)
    (local $c7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 76))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 97))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 121))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 101))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 114))
      (then
        (return (i32.const 99))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 32))
      (then
        (return (i32.const 99))
      )
    )
    (local.set $c6 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)))
    (if (i32.eq (local.get $p1) (i32.const 7))
      (then
        (if (i32.eq (local.get $c6) (i32.const 48))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $c6) (i32.const 49))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $c6) (i32.const 51))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 99))
      )
    )
    (if (i32.ne (local.get $c6) (i32.const 50))
      (then
        (return (i32.const 99))
      )
    )
    (local.set $c7 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)))
    (if (i32.eq (local.get $c7) (i32.const 65))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $c7) (i32.const 66))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 99)
  )
  (export "layerCode" (func $layerCode))

  ;; pure flow: isNodeModules
  (func $isNodeModules (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 12))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 0) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 2) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 4) (i32.const 95)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 5) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 6) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 7) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 8) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 9) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 10) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 11) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isNodeModules" (func $isNodeModules))

  ;; pure flow: isDotGit
  (func $isDotGit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 0) (i32.const 46)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1) (i32.const 103)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 3) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDotGit" (func $isDotGit))

  ;; pure flow: isBuildDir
  (func $isBuildDir (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 5))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 0) (i32.const 98)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 2) (i32.const 105)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 3) (i32.const 108)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 4) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isBuildDir" (func $isBuildDir))

  ;; pure flow: skipEntryK3
  (func $skipEntryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isNodeModules (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isDotGit (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isBuildDir (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 0))
          (then
            (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 46))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "skipEntryK3" (func $skipEntryK3))

  ;; pure flow: endsWithMdK3
  (func $endsWithMdK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 3))) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2))) (i32.const 109))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "endsWithMdK3" (func $endsWithMdK3))

  ;; pure flow: isExternalUrlK3
  (func $isExternalUrlK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $c4 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 0) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 1) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 3) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $c4 (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)))
    (if (i32.eq (local.get $c4) (i32.const 58))
      (then
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 5) (i32.const 47)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 6) (i32.const 47)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c4) (i32.const 115))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 8))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 5) (i32.const 58)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 6) (i32.const 47)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 7) (i32.const 47)) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isExternalUrlK3" (func $isExternalUrlK3))

)