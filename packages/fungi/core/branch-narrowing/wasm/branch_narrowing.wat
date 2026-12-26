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

  ;; pure flow: bnAndK3
  (func $bnAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "bnAndK3" (func $bnAndK3))

  ;; pure flow: bnIntervalK3
  (func $bnIntervalK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bnIntervalK3" (func $bnIntervalK3))

  ;; pure flow: bnIndexK3
  (func $bnIndexK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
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
  (export "bnIndexK3" (func $bnIndexK3))

  ;; pure flow: bnEffectiveOperator
  (func $bnEffectiveOperator (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (return (i32.const 1))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 2))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 3))
          (then
            (return (i32.const 3))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 4))
          (then
            (return (i32.const 4))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 5))
          (then
            (return (i32.const 5))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 6))
          (then
            (return (i32.const 6))
          )
          (else
        (return (i32.const 0))
          )
        )
          )
        )
          )
        )
          )
        )
          )
        )
          )
        )
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (return (i32.const 4))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 3))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 3))
          (then
            (return (i32.const 2))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 4))
          (then
            (return (i32.const 1))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 5))
          (then
            (return (i32.const 6))
          )
          (else
        (if (i32.eq (local.get $p0) (i32.const 6))
          (then
            (return (i32.const 5))
          )
          (else
        (return (i32.const 0))
          )
        )
          )
        )
          )
        )
          )
        )
          )
        )
          )
        )
      )
    )
    (i32.const 0)
  )
  (export "bnEffectiveOperator" (func $bnEffectiveOperator))

  ;; pure flow: bnSwapOperator
  (func $bnSwapOperator (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 3))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 5))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 6))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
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
  (export "bnSwapOperator" (func $bnSwapOperator))

  ;; pure flow: bnNarrowState
  (func $bnNarrowState (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.le_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.lt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.lt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (if (i32.eq (local.get $p3) (local.get $p4))
              (then
                (if (i32.eq (local.get $p1) (local.get $p3))
                  (then
                    (return (i32.const 2))
                  )
                )
                (return (i32.const 1))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const 1))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "bnNarrowState" (func $bnNarrowState))

  ;; pure flow: bnPredecessor
  (func $bnPredecessor (param $p0 i32) (result i32)
    (local $preceding i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -2147483647))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $preceding (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 1)))
    (local.get $preceding)
  )
  (export "bnPredecessor" (func $bnPredecessor))

  ;; pure flow: bnSuccessor
  (func $bnSuccessor (param $p0 i32) (result i32)
    (local $following i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (i32.const 2147483646))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -2147483647))
      (then
        (return (i32.const -2147483647))
      )
    )
    (local.set $following (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
    (local.get $following)
  )
  (export "bnSuccessor" (func $bnSuccessor))

  ;; pure flow: bnUpperK3
  (func $bnUpperK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $strictUpper i32)
    (local $excludedUpper i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $bnNarrowState (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p2) (local.get $p4))
          (then
            (if (i32.eq (local.get $p5) (local.get $p2))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (local.set $strictUpper (call $bnPredecessor (local.get $p4)))
        (if (i32.eq (local.get $p5) (local.get $strictUpper))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.le_s (local.get $p2) (local.get $p4))
          (then
            (if (i32.eq (local.get $p5) (local.get $p2))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (local.get $p4))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p5) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (local.get $p5) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.le_s (local.get $p2) (local.get $p4))
          (then
            (if (i32.eq (local.get $p5) (local.get $p2))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (local.get $p4))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.ne (local.get $p3) (local.get $p4))
          (then
            (if (i32.eq (local.get $p5) (local.get $p2))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p2) (local.get $p3))
          (then
            (if (i32.eq (local.get $p5) (local.get $p2))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (local.set $excludedUpper (call $bnPredecessor (local.get $p2)))
        (if (i32.eq (local.get $p5) (local.get $excludedUpper))
          (then
            (return (i32.const 1))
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
  (export "bnUpperK3" (func $bnUpperK3))

  ;; pure flow: bnLowerK3
  (func $bnLowerK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $strictLower i32)
    (local $excludedLower i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $bnNarrowState (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p5) (local.get $p1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p5) (local.get $p1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p3))
          (then
            (if (i32.eq (local.get $p5) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (local.set $strictLower (call $bnSuccessor (local.get $p3)))
        (if (i32.eq (local.get $p5) (local.get $strictLower))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p3))
          (then
            (if (i32.eq (local.get $p5) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p3))
          (then
            (if (i32.eq (local.get $p5) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.ne (local.get $p3) (local.get $p4))
          (then
            (if (i32.eq (local.get $p5) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.ne (local.get $p1) (local.get $p3))
          (then
            (if (i32.eq (local.get $p5) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (local.set $excludedLower (call $bnSuccessor (local.get $p1)))
        (if (i32.eq (local.get $p5) (local.get $excludedLower))
          (then
            (return (i32.const 1))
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
  (export "bnLowerK3" (func $bnLowerK3))

  ;; pure flow: bnSelfState
  (func $bnSelfState (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 2))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "bnSelfState" (func $bnSelfState))

  ;; pure flow: bnSameK3
  (func $bnSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bnSameK3" (func $bnSameK3))

  ;; pure flow: bnOrderK3
  (func $bnOrderK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $expectedCondition i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 127))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $expectedCondition (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $p2) (local.get $expectedCondition))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bnOrderK3" (func $bnOrderK3))

  ;; pure flow: bnCompleteK3
  (func $bnCompleteK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $remainderSteps i32)
    (local $rounds i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 128))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (if (i32.ne (local.get $p2) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $remainderSteps (i32.rem_s (local.get $p0) (local.get $p1)))
        (if (i32.ne (local.get $remainderSteps) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (local.set $rounds (i32.div_s (local.get $p0) (local.get $p1)))
        (if (i32.le_s (local.get $rounds) (i32.const 4))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "bnCompleteK3" (func $bnCompleteK3))

  ;; pure flow: bnJoinK3
  (func $bnJoinK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p2))
      (then
        (if (i32.ne (local.get $p4) (local.get $p0))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ge_s (local.get $p1) (local.get $p3))
          (then
            (if (i32.eq (local.get $p5) (local.get $p1))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p5) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p4) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p3))
      (then
        (if (i32.eq (local.get $p5) (local.get $p1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p5) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bnJoinK3" (func $bnJoinK3))

  ;; pure flow: bnRangeK3
  (func $bnRangeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "bnRangeK3" (func $bnRangeK3))

  ;; pure flow: bnProveK3
  (func $bnProveK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.le_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (if (i32.eq (local.get $p3) (local.get $p4))
              (then
                (if (i32.eq (local.get $p1) (local.get $p3))
                  (then
                    (return (i32.const 1))
                  )
                )
                (return (i32.const 0))
              )
            )
            (return (i32.const 0))
          )
        )
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.lt_s (local.get $p2) (local.get $p3))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.gt_s (local.get $p1) (local.get $p4))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "bnProveK3" (func $bnProveK3))

  ;; pure flow: bnConcreteK3
  (func $bnConcreteK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.ne (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "bnConcreteK3" (func $bnConcreteK3))

  ;; pure flow: bnMemberK3
  (func $bnMemberK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
  (export "bnMemberK3" (func $bnMemberK3))

  ;; pure flow: bnOutsideK3
  (func $bnOutsideK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bnOutsideK3" (func $bnOutsideK3))

  ;; pure flow: bnReleaseK3
  (func $bnReleaseK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $bnAndK3 (local.get $p0) (call $bnAndK3 (local.get $p1) (call $bnAndK3 (local.get $p2) (call $bnAndK3 (local.get $p3) (local.get $p4)))))
  )
  (export "bnReleaseK3" (func $bnReleaseK3))

  ;; pure flow: bnAdmitK3
  (func $bnAdmitK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $bnEvidenceK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $bnRefuteK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $bnRefuteK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $bnInconclusiveK3 (local.get $p1)))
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
  (export "bnAdmitK3" (func $bnAdmitK3))

  ;; pure flow: bnRefuteK3
  (func $bnRefuteK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "bnRefuteK3" (func $bnRefuteK3))

  ;; pure flow: bnInconclusiveK3
  (func $bnInconclusiveK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "bnInconclusiveK3" (func $bnInconclusiveK3))

  ;; pure flow: bnEvidenceK3
  (func $bnEvidenceK3 (param $p0 i32) (result i32)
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
  (export "bnEvidenceK3" (func $bnEvidenceK3))

  ;; pure flow: bnExitK3
  (func $bnExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bnExitK3" (func $bnExitK3))

)