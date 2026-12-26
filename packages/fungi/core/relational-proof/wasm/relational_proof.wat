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

  ;; pure flow: rpAndK3
  (func $rpAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "rpAndK3" (func $rpAndK3))

  ;; pure flow: rpEvidenceK3
  (func $rpEvidenceK3 (param $p0 i32) (result i32)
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
  (export "rpEvidenceK3" (func $rpEvidenceK3))

  ;; pure flow: rpNodeK3
  (func $rpNodeK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16))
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
  (export "rpNodeK3" (func $rpNodeK3))

  ;; pure flow: rpEdgeK3
  (func $rpEdgeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const -1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (call $rpAndK3 (call $rpNodeK3 (local.get $p0) (local.get $p3)) (call $rpNodeK3 (local.get $p1) (local.get $p3)))
  )
  (export "rpEdgeK3" (func $rpEdgeK3))

  ;; pure flow: rpBranchBound
  (func $rpBranchBound (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $strictUpper i32)
    (local $strictLower i32)
    (local $lower i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.ne (call $rpNodeK3 (local.get $p0) (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -999))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 999))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (local.set $strictUpper (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1)))
        (return (local.get $strictUpper))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (local.set $strictLower (call $fungi_checked_sub_i32 (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p2)) (i32.const 1)))
        (return (local.get $strictLower))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (local.set $lower (call $fungi_checked_sub_i32 (i32.const 0) (local.get $p2)))
        (return (local.get $lower))
      )
    )
    (i32.const 2147483647)
  )
  (export "rpBranchBound" (func $rpBranchBound))

  ;; pure flow: rpStepK3
  (func $rpStepK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (i32.const 17))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -16000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (call $rpEdgeK3 (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6))
  )
  (export "rpStepK3" (func $rpStepK3))

  ;; pure flow: rpSum
  (func $rpSum (param $p0 i32) (param $p1 i32) (result i32)
    (local $total i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -16000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $total (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (local.get $total)
  )
  (export "rpSum" (func $rpSum))

  ;; pure flow: rpEntailK3
  (func $rpEntailK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 17))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -17000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 17000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const -1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rpNodeK3 (local.get $p3) (local.get $p5)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpEntailK3" (func $rpEntailK3))

  ;; pure flow: rpCycleK3
  (func $rpCycleK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 17))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -17000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rpNodeK3 (local.get $p0) (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpCycleK3" (func $rpCycleK3))

  ;; pure flow: rpValueK3
  (func $rpValueK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "rpValueK3" (func $rpValueK3))

  ;; pure flow: rpSatisfiesK3
  (func $rpSatisfiesK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $difference i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $difference (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p0)))
    (if (i32.le_s (local.get $difference) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpSatisfiesK3" (func $rpSatisfiesK3))

  ;; pure flow: rpViolatesK3
  (func $rpViolatesK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $difference i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const -100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const -1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $difference (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p0)))
    (if (i32.gt_s (local.get $difference) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpViolatesK3" (func $rpViolatesK3))

  ;; pure flow: rpCertificateK3
  (func $rpCertificateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $rpAndK3 (local.get $p0) (call $rpAndK3 (local.get $p1) (call $rpAndK3 (local.get $p2) (local.get $p3))))
  )
  (export "rpCertificateK3" (func $rpCertificateK3))

  ;; pure flow: rpAdmitK3
  (func $rpAdmitK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $rpEvidenceK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $rpRefuteK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $rpRefuteK3 (local.get $p1)))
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
  (export "rpAdmitK3" (func $rpAdmitK3))

  ;; pure flow: rpRefuteK3
  (func $rpRefuteK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "rpRefuteK3" (func $rpRefuteK3))

  ;; pure flow: rpExitK3
  (func $rpExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rpExitK3" (func $rpExitK3))

)