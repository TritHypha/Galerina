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

  ;; pure flow: srAndK3
  (func $srAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "srAndK3" (func $srAndK3))

  ;; pure flow: srCountK3
  (func $srCountK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p1))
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
  (export "srCountK3" (func $srCountK3))

  ;; pure flow: srRefK3
  (func $srRefK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "srRefK3" (func $srRefK3))

  ;; pure flow: srIndexK3
  (func $srIndexK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
  (export "srIndexK3" (func $srIndexK3))

  ;; pure flow: srTypeK3
  (func $srTypeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.eq (local.get $p0) (i32.const 2))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "srTypeK3" (func $srTypeK3))

  ;; pure flow: srLiveK3
  (func $srLiveK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "srLiveK3" (func $srLiveK3))

  ;; pure flow: srSameK3
  (func $srSameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "srSameK3" (func $srSameK3))

  ;; pure flow: srGuardK3
  (func $srGuardK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "srGuardK3" (func $srGuardK3))

  ;; pure flow: srPlanK3
  (func $srPlanK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 8))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32))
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "srPlanK3" (func $srPlanK3))

  ;; pure flow: srModeK3
  (func $srModeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 2))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "srModeK3" (func $srModeK3))

  ;; pure flow: srLocalK3
  (func $srLocalK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 31))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 31))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "srLocalK3" (func $srLocalK3))

  ;; pure flow: srBudgetK3
  (func $srBudgetK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "srBudgetK3" (func $srBudgetK3))

  ;; pure flow: srLowerK3
  (func $srLowerK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p1) (i32.const 3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ne (local.get $p1) (i32.const 3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 2))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p2) (i32.const 11))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (if (i32.eq (local.get $p2) (i32.const 3))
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
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p2) (i32.const 12))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (if (i32.eq (local.get $p2) (i32.const 4))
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
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p2) (i32.const 13))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (if (i32.eq (local.get $p2) (i32.const 5))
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
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p2) (i32.const 14))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (if (i32.eq (local.get $p2) (i32.const 6))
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
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (if (i32.ne (local.get $p1) (i32.const 3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 7))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (if (i32.ne (local.get $p1) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 8))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (if (i32.ne (local.get $p1) (i32.const 3))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 9))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p2) (i32.const 15))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
          (else
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (if (i32.eq (local.get $p2) (i32.const 10))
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
  (export "srLowerK3" (func $srLowerK3))

  ;; pure flow: srCoverageK3
  (func $srCoverageK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "srCoverageK3" (func $srCoverageK3))

  ;; pure flow: srPromotedK3
  (func $srPromotedK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "srPromotedK3" (func $srPromotedK3))

  ;; pure flow: srAdmitK3
  (func $srAdmitK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $srAndK3 (local.get $p0) (call $srAndK3 (local.get $p1) (call $srAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "srAdmitK3" (func $srAdmitK3))

  ;; pure flow: srExitK3
  (func $srExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "srExitK3" (func $srExitK3))

)