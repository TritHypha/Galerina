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

  ;; pure flow: lowerAscii
  (func $lowerAscii (param $p0 i32) (result i32)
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
  (export "lowerAscii" (func $lowerAscii))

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

  ;; pure flow: eqLowerAt
  (func $eqLowerAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.eq (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)))) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqLowerAt" (func $eqLowerAt))

  ;; pure flow: addBitBounded
  (func $addBitBounded (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 67108864))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (local.get $p0)
  )
  (export "addBitBounded" (func $addBitBounded))

  ;; pure flow: plusBounded
  (func $plusBounded (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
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
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "plusBounded" (func $plusBounded))

  ;; pure flow: minInt
  (func $minInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "minInt" (func $minInt))

  ;; pure flow: nextWindowPos
  (func $nextWindowPos (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (local.get $p1))
      )
    )
    (call $minInt (call $fungi_checked_add_i32 (local.get $p0) (i32.const 65536)) (local.get $p1))
  )
  (export "nextWindowPos" (func $nextWindowPos))

  ;; pure flow: ltBit
  (func $ltBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "ltBit" (func $ltBit))

  ;; pure flow: nonNegBit
  (func $nonNegBit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "nonNegBit" (func $nonNegBit))

  ;; pure flow: hitIndex
  (func $hitIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "hitIndex" (func $hitIndex))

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

  ;; pure flow: stepWhile
  (func $stepWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const 67108864))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p1))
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
  (export "stepWhile" (func $stepWhile))

  ;; pure flow: isAsciiLetterCu
  (func $isAsciiLetterCu (param $p0 i32) (result i32)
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
    (i32.const 0)
  )
  (export "isAsciiLetterCu" (func $isAsciiLetterCu))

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

  ;; pure flow: isSpaceCu
  (func $isSpaceCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 9)) (then (i32.le_s (local.get $p0) (i32.const 13))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 160))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5760))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 8192)) (then (i32.le_s (local.get $p0) (i32.const 8202))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8239))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8287))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12288))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 65279))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSpaceCu" (func $isSpaceCu))

  ;; pure flow: isTitleTailCu
  (func $isTitleTailCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 39))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 96))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 41))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 93))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isSpaceCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isTitleTailCu" (func $isTitleTailCu))

  ;; pure flow: isReportTailCu
  (func $isReportTailCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 124))
      (then
        (return (i32.const 0))
      )
    )
    (call $isTitleTailCu (local.get $p0))
  )
  (export "isReportTailCu" (func $isReportTailCu))

  ;; pure flow: scanTailWin
  (func $scanTailWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $i i32)
    (local $count i32)
    (local $__while_fuel_0 i32)
    (local $cu i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $count (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $cu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $tailClass (local.get $cu) (local.get $p4)))
        (local.set $count (call $addBitBounded (local.get $count) (local.get $m)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (call $plusBounded (local.get $p2) (local.get $count))
  )
  (export "scanTailWin" (func $scanTailWin))

  ;; pure flow: scanTailEnd
  (func $scanTailEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $end i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (local.set $pos (local.get $p2))
    (local.set $hit (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $end (call $scanTailWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit) (local.get $p3)))
        (local.set $stopped (call $ltBit (local.get $end) (local.get $limit)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $end) (local.get $stopped)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $stopped)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "scanTailEnd" (func $scanTailEnd))

  ;; pure flow: tailClass
  (func $tailClass (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $isReportTailCu (local.get $p0)))
      )
    )
    (call $isTitleTailCu (local.get $p0))
  )
  (export "tailClass" (func $tailClass))

  ;; pure flow: sep12BackslashEnd
  (func $sep12BackslashEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 92))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 92)) (i32.const 1))
      (then
        (return (call $plusBounded (local.get $p2) (i32.const 2)))
      )
    )
    (call $plusBounded (local.get $p2) (i32.const 1))
  )
  (export "sep12BackslashEnd" (func $sep12BackslashEnd))

  ;; pure flow: sep12AnySlashEnd
  (func $sep12AnySlashEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 1)))) (i32.const 1))
      (then
        (return (call $plusBounded (local.get $p2) (i32.const 2)))
      )
    )
    (call $plusBounded (local.get $p2) (i32.const 1))
  )
  (export "sep12AnySlashEnd" (func $sep12AnySlashEnd))

  ;; pure flow: sep12End
  (func $sep12End (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (call $sep12BackslashEnd (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (call $sep12AnySlashEnd (local.get $p0) (local.get $p1) (local.get $p2))
  )
  (export "sep12End" (func $sep12End))

  ;; pure flow: isUsersExactAt
  (func $isUsersExactAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 85)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isUsersExactAt" (func $isUsersExactAt))

  ;; pure flow: isUsersFoldAt
  (func $isUsersFoldAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 117)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isUsersFoldAt" (func $isUsersFoldAt))

  ;; pure flow: isHomeFoldAt
  (func $isHomeFoldAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 109)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isHomeFoldAt" (func $isHomeFoldAt))

  ;; pure flow: isWwwProjectsExactAt
  (func $isWwwProjectsExactAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 106)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 9) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 10) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isWwwProjectsExactAt" (func $isWwwProjectsExactAt))

  ;; pure flow: isWwwProjectsFoldAt
  (func $isWwwProjectsFoldAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 119)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 112)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 114)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 106)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 7) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 99)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 9) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $eqLowerAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 10) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isWwwProjectsFoldAt" (func $isWwwProjectsFoldAt))

  ;; pure flow: titleWinPathEnd
  (func $titleWinPathEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $uPos i32)
    (local $tailStart i32)
    (local $tailEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.eq (call $isAsciiLetterCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 58)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $uPos (call $sep12End (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 2)) (i32.const 0)))
    (if (i32.lt_s (local.get $uPos) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isUsersExactAt (local.get $p0) (local.get $p1) (local.get $uPos)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $tailStart (call $sep12End (local.get $p0) (local.get $p1) (call $plusBounded (local.get $uPos) (i32.const 5)) (i32.const 0)))
    (if (i32.lt_s (local.get $tailStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $tailEnd (call $scanTailEnd (local.get $p0) (local.get $p1) (local.get $tailStart) (i32.const 0)))
    (if (i32.le_s (local.get $tailEnd) (local.get $tailStart))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $tailEnd)
  )
  (export "titleWinPathEnd" (func $titleWinPathEnd))

  ;; pure flow: nextTitleWinPathStartWin
  (func $nextTitleWinPathStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $titleWinPathEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextTitleWinPathStartWin" (func $nextTitleWinPathStartWin))

  ;; pure flow: nextTitleWinPathStart
  (func $nextTitleWinPathStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextTitleWinPathStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextTitleWinPathStart" (func $nextTitleWinPathStart))

  ;; pure flow: titleWwwPathEnd
  (func $titleWwwPathEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $sepPos i32)
    (local $wPos i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.eq (call $isWwwProjectsExactAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (local.set $sepPos (call $plusBounded (local.get $p2) (i32.const 11)))
        (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $sepPos))) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $scanTailEnd (local.get $p0) (local.get $p1) (call $plusBounded (local.get $sepPos) (i32.const 1)) (i32.const 0)))
      )
    )
    (if (i32.eq (call $isAsciiLetterCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 58)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $wPos (call $sep12End (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 2)) (i32.const 0)))
    (if (i32.lt_s (local.get $wPos) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isWwwProjectsExactAt (local.get $p0) (local.get $p1) (local.get $wPos)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $sepPos (call $plusBounded (local.get $wPos) (i32.const 11)))
    (if (i32.eq (call $isSlashCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $sepPos))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $scanTailEnd (local.get $p0) (local.get $p1) (call $plusBounded (local.get $sepPos) (i32.const 1)) (i32.const 0))
  )
  (export "titleWwwPathEnd" (func $titleWwwPathEnd))

  ;; pure flow: nextTitleWwwPathStartWin
  (func $nextTitleWwwPathStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $titleWwwPathEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextTitleWwwPathStartWin" (func $nextTitleWwwPathStartWin))

  ;; pure flow: nextTitleWwwPathStart
  (func $nextTitleWwwPathStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextTitleWwwPathStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextTitleWwwPathStart" (func $nextTitleWwwPathStart))

  ;; pure flow: redactWinPathEnd
  (func $redactWinPathEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $uPos i32)
    (local $tailStart i32)
    (local $tailEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.eq (call $isAsciiLetterCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 58)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $uPos (call $sep12End (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 2)) (i32.const 1)))
    (if (i32.lt_s (local.get $uPos) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isUsersFoldAt (local.get $p0) (local.get $p1) (local.get $uPos)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $tailStart (call $sep12End (local.get $p0) (local.get $p1) (call $plusBounded (local.get $uPos) (i32.const 5)) (i32.const 1)))
    (if (i32.lt_s (local.get $tailStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $tailEnd (call $scanTailEnd (local.get $p0) (local.get $p1) (local.get $tailStart) (i32.const 1)))
    (if (i32.le_s (local.get $tailEnd) (local.get $tailStart))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $tailEnd)
  )
  (export "redactWinPathEnd" (func $redactWinPathEnd))

  ;; pure flow: nextRedactWinPathStartWin
  (func $nextRedactWinPathStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $redactWinPathEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextRedactWinPathStartWin" (func $nextRedactWinPathStartWin))

  ;; pure flow: nextRedactWinPathStart
  (func $nextRedactWinPathStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextRedactWinPathStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextRedactWinPathStart" (func $nextRedactWinPathStart))

  ;; pure flow: posixDriveUsersTailStart
  (func $posixDriveUsersTailStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiLetterCu (call $unitAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 1)))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 47)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isUsersFoldAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 3))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 8) (i32.const 47)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $p2) (i32.const 9))
  )
  (export "posixDriveUsersTailStart" (func $posixDriveUsersTailStart))

  ;; pure flow: posixHomeDirTailStart
  (func $posixHomeDirTailStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isHomeFoldAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 1))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 47)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $p2) (i32.const 6))
  )
  (export "posixHomeDirTailStart" (func $posixHomeDirTailStart))

  ;; pure flow: posixUsersDirTailStart
  (func $posixUsersDirTailStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isUsersFoldAt (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 1))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $eqAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 47)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $plusBounded (local.get $p2) (i32.const 7))
  )
  (export "posixUsersDirTailStart" (func $posixUsersDirTailStart))

  ;; pure flow: posixHomeTailStart
  (func $posixHomeTailStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    (local $h i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 47))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $a (call $posixDriveUsersTailStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.ge_s (local.get $a) (i32.const 0))
      (then
        (return (local.get $a))
      )
    )
    (local.set $h (call $posixHomeDirTailStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.ge_s (local.get $h) (i32.const 0))
      (then
        (return (local.get $h))
      )
    )
    (call $posixUsersDirTailStart (local.get $p0) (local.get $p1) (local.get $p2))
  )
  (export "posixHomeTailStart" (func $posixHomeTailStart))

  ;; pure flow: redactPosixPathEnd
  (func $redactPosixPathEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $tailStart i32)
    (local $tailEnd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (local.set $tailStart (call $posixHomeTailStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $tailStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $tailEnd (call $scanTailEnd (local.get $p0) (local.get $p1) (local.get $tailStart) (i32.const 1)))
    (if (i32.le_s (local.get $tailEnd) (local.get $tailStart))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $tailEnd)
  )
  (export "redactPosixPathEnd" (func $redactPosixPathEnd))

  ;; pure flow: nextRedactPosixPathStartWin
  (func $nextRedactPosixPathStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $redactPosixPathEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextRedactPosixPathStartWin" (func $nextRedactPosixPathStartWin))

  ;; pure flow: nextRedactPosixPathStart
  (func $nextRedactPosixPathStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextRedactPosixPathStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextRedactPosixPathStart" (func $nextRedactPosixPathStart))

  ;; pure flow: redactWwwPathEnd
  (func $redactWwwPathEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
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
    (if (i32.eq (call $isWwwProjectsFoldAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $scanTailEnd (local.get $p0) (local.get $p1) (call $plusBounded (local.get $p2) (i32.const 11)) (i32.const 1))
  )
  (export "redactWwwPathEnd" (func $redactWwwPathEnd))

  ;; pure flow: nextRedactWwwPathStartWin
  (func $nextRedactWwwPathStartWin (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $end i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $end (call $redactWwwPathEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegBit (local.get $end)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIdx (local.get $i) (local.get $p3) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextRedactWwwPathStartWin" (func $nextRedactWwwPathStartWin))

  ;; pure flow: nextRedactWwwPathStart
  (func $nextRedactWwwPathStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $limit i32)
    (local $w i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $pos (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $limit (call $nextWindowPos (local.get $pos) (local.get $p1) (i32.const 0)))
        (local.set $w (call $nextRedactWwwPathStartWin (local.get $p0) (local.get $p1) (local.get $pos) (local.get $limit)))
        (local.set $m (call $nonNegBit (local.get $w)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $w) (local.get $m)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "nextRedactWwwPathStart" (func $nextRedactWwwPathStart))

  ;; pure flow: dotEscapeKind
  (func $dotEscapeKind (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "dotEscapeKind" (func $dotEscapeKind))

)