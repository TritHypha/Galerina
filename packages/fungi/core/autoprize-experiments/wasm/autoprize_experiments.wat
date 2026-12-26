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

  ;; pure flow: aeAndK3
  (func $aeAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "aeAndK3" (func $aeAndK3))

  ;; pure flow: aeEvidenceK3
  (func $aeEvidenceK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "aeEvidenceK3" (func $aeEvidenceK3))

  ;; pure flow: aeRoundStep
  (func $aeRoundStep (param $p0 i32) (param $p1 i32) (result i32)
    (local $q i32)
    (local $r i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 134217728))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (i32.rem_s (local.get $p1) (i32.const 2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $q (i32.div_s (local.get $p0) (local.get $p1)))
    (local.set $r (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (call $fungi_checked_mul_i32 (local.get $r) (i32.const 2)) (local.get $p1))
      (then
        (return (call $fungi_checked_mul_i32 (local.get $q) (local.get $p1)))
      )
    )
    (if (i32.gt_s (call $fungi_checked_mul_i32 (local.get $r) (i32.const 2)) (local.get $p1))
      (then
        (return (call $fungi_checked_mul_i32 (call $fungi_checked_add_i32 (local.get $q) (i32.const 1)) (local.get $p1)))
      )
    )
    (if (i32.eq (i32.rem_s (local.get $q) (i32.const 2)) (i32.const 0))
      (then
        (return (call $fungi_checked_mul_i32 (local.get $q) (local.get $p1)))
      )
    )
    (call $fungi_checked_mul_i32 (call $fungi_checked_add_i32 (local.get $q) (i32.const 1)) (local.get $p1))
  )
  (export "aeRoundStep" (func $aeRoundStep))

  ;; pure flow: aeRoundMagnitude
  (func $aeRoundMagnitude (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 33554432))
      (then
        (return (call $aeRoundStep (local.get $p0) (i32.const 2)))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 67108864))
      (then
        (return (call $aeRoundStep (local.get $p0) (i32.const 4)))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 134217728))
      (then
        (return (call $aeRoundStep (local.get $p0) (i32.const 8)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 134217728))
      (then
        (return (local.get $p0))
      )
    )
    (i32.const -1)
  )
  (export "aeRoundMagnitude" (func $aeRoundMagnitude))

  ;; pure flow: aeRound
  (func $aeRound (param $p0 i32) (result i32)
    (local $magnitude i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -134217728))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 134217728))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (local.set $magnitude (call $aeRoundMagnitude (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p0))))
        (if (i32.lt_s (local.get $magnitude) (i32.const 0))
          (then
            (return (i32.const 2147483647))
          )
        )
        (if (i32.gt_s (local.get $magnitude) (i32.const 134217728))
          (then
            (return (i32.const 2147483647))
          )
        )
        (return (call $fungi_checked_sub_i32 (i32.const 0) (local.get $magnitude)))
      )
    )
    (call $aeRoundMagnitude (local.get $p0))
  )
  (export "aeRound" (func $aeRound))

  ;; pure flow: aeDirectWitness
  (func $aeDirectWitness (param $p0 i32) (param $p1 i32) (result i32)
    (local $a11 i32)
    (local $negativeOne i32)
    (local $c00 i32)
    (local $c01 i32)
    (local $c10 i32)
    (local $negativeV i32)
    (local $c11 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $a11 (i32.const 16777216))
    (local.set $negativeOne (call $fungi_checked_sub_i32 (i32.const 0) (local.get $a11)))
    (local.set $c00 (call $fungi_checked_add_i32 (local.get $a11) (local.get $negativeOne)))
    (local.set $c01 (call $fungi_checked_add_i32 (local.get $negativeOne) (local.get $a11)))
    (local.set $c10 (call $fungi_checked_add_i32 (local.get $p0) (local.get $negativeOne)))
    (local.set $negativeV (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p0)))
    (local.set $c11 (call $fungi_checked_add_i32 (local.get $negativeV) (local.get $a11)))
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (local.get $c00))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (local.get $c01))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (local.get $c10))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (local.get $c11))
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
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "aeDirectWitness" (func $aeDirectWitness))

  ;; pure flow: aeWinogradWitness
  (func $aeWinogradWitness (param $p0 i32) (param $p1 i32) (result i32)
    (local $s1 i32)
    (local $s2 i32)
    (local $s3 i32)
    (local $s4 i32)
    (local $doubled i32)
    (local $negative i32)
    (local $product5 i32)
    (local $product6 i32)
    (local $product7 i32)
    (local $u2 i32)
    (local $u3 i32)
    (local $partial i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $s1 (call $aeRound (call $fungi_checked_add_i32 (local.get $p0) (i32.const 16777216))))
    (if (i32.lt_s (local.get $s1) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $s1) (i32.const 33554432))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $s2 (call $aeRound (call $fungi_checked_sub_i32 (local.get $s1) (i32.const 16777216))))
    (if (i32.lt_s (local.get $s2) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $s2) (i32.const 16777216))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $s3 (call $aeRound (call $fungi_checked_sub_i32 (i32.const 16777216) (local.get $p0))))
    (if (i32.lt_s (local.get $s3) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $s3) (i32.const 16777216))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $s4 (call $aeRound (call $fungi_checked_sub_i32 (i32.const 16777216) (local.get $s2))))
    (if (i32.lt_s (local.get $s4) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $s4) (i32.const 16777216))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $doubled (call $fungi_checked_mul_i32 (local.get $s1) (i32.const 2)))
    (local.set $negative (call $fungi_checked_sub_i32 (i32.const 0) (local.get $doubled)))
    (local.set $product5 (call $aeRound (local.get $negative)))
    (if (i32.lt_s (local.get $product5) (i32.const -67108864))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $product5) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $product6 (call $aeRound (call $fungi_checked_mul_i32 (local.get $s2) (i32.const 3))))
    (if (i32.lt_s (local.get $product6) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $product6) (i32.const 50331648))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $product7 (call $aeRound (call $fungi_checked_mul_i32 (local.get $s3) (i32.const 2))))
    (if (i32.lt_s (local.get $product7) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $product7) (i32.const 33554432))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $u2 (call $aeRound (call $fungi_checked_add_i32 (i32.const 16777216) (local.get $product6))))
    (if (i32.lt_s (local.get $u2) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $u2) (i32.const 67108864))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $u3 (call $aeRound (call $fungi_checked_add_i32 (local.get $u2) (local.get $product7))))
    (if (i32.lt_s (local.get $u3) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $u3) (i32.const 100663296))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $partial (call $aeRound (call $fungi_checked_add_i32 (local.get $u2) (local.get $s4))))
    (if (i32.lt_s (local.get $partial) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $partial) (i32.const 83886080))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $aeRound (call $fungi_checked_add_i32 (local.get $partial) (local.get $product5))))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $aeRound (call $fungi_checked_sub_i32 (local.get $u3) (i32.const 67108864))))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $aeRound (call $fungi_checked_add_i32 (local.get $u3) (local.get $product5))))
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
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "aeWinogradWitness" (func $aeWinogradWitness))

  ;; pure flow: aeWitnessElementK3
  (func $aeWitnessElementK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (call $aeDirectWitness (local.get $p0) (local.get $p1)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (call $aeWinogradWitness (local.get $p0) (local.get $p1)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "aeWitnessElementK3" (func $aeWitnessElementK3))

  ;; pure flow: aeAccuracyK3
  (func $aeAccuracyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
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
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "aeAccuracyK3" (func $aeAccuracyK3))

  ;; pure flow: aeIsolationK3
  (func $aeIsolationK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 15))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $aeEqualK3 (local.get $p1) (i32.const 1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $aeEqualK3 (local.get $p1) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $aeEqualK3 (local.get $p1) (i32.const 4)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $aeEqualK3 (local.get $p1) (i32.const 8)))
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
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "aeIsolationK3" (func $aeIsolationK3))

  ;; pure flow: aeEqualK3
  (func $aeEqualK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "aeEqualK3" (func $aeEqualK3))

  ;; pure flow: aeOrderK3
  (func $aeOrderK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 63))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (i32.rem_s (local.get $p1) (i32.const 2)) (i32.const 0))
      (then
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "aeOrderK3" (func $aeOrderK3))

  ;; pure flow: aePairK3
  (func $aePairK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $aeAndK3 (local.get $p0) (call $aeAndK3 (local.get $p1) (call $aeAndK3 (local.get $p2) (call $aeAndK3 (local.get $p3) (call $aeOrderK3 (local.get $p4) (local.get $p5))))))
  )
  (export "aePairK3" (func $aePairK3))

  ;; pure flow: aeGainK3
  (func $aeGainK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.gt_s (local.get $p0) (i32.const 20000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 20000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 100)) (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 99)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "aeGainK3" (func $aeGainK3))

  ;; pure flow: aeStageK3
  (func $aeStageK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $clocks i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $clocks (call $aeAndK3 (local.get $p6) (local.get $p7)))
    (if (i32.eq (local.get $clocks) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (call $fungi_checked_mul_i32 (local.get $p4) (i32.const 2)) (local.get $p5))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $clocks)
  )
  (export "aeStageK3" (func $aeStageK3))

  ;; pure flow: aeReviewK3
  (func $aeReviewK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $experiments i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $experiments (call $aeAndK3 (call $aeAndK3 (local.get $p2) (local.get $p3)) (call $aeAndK3 (local.get $p4) (local.get $p5))))
    (call $aeAndK3 (local.get $p0) (call $aeAndK3 (local.get $p1) (call $aeAndK3 (local.get $experiments) (call $aeAndK3 (local.get $p6) (local.get $p7)))))
  )
  (export "aeReviewK3" (func $aeReviewK3))

  ;; pure flow: aePrefetchK3
  (func $aePrefetchK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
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
  (export "aePrefetchK3" (func $aePrefetchK3))

  ;; pure flow: aeExitK3
  (func $aeExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "aeExitK3" (func $aeExitK3))

)