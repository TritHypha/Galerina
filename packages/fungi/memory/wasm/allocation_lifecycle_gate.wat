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

  ;; pure flow: allocationLifecycleEvidenceK3
  (func $allocationLifecycleEvidenceK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (i32.const 1)
  )
  (export "allocationLifecycleEvidenceK3" (func $allocationLifecycleEvidenceK3))

  ;; pure flow: allocationLifecyclePages
  (func $allocationLifecyclePages (param $p0 i32) (param $p1 i32) (result i32)
    (local $whole i32)
    (local $rem i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 67108864))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.ne (local.get $p1) (i32.const 4096)) (then (i32.ne (local.get $p1) (i32.const 8192))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 16384))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 32768))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 65536))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 131072))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 262144))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 524288))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 1048576))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 2097152))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 4194304))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 8388608))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 16777216))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 33554432))) (else (i32.const 0))) (then (i32.ne (local.get $p1) (i32.const 67108864))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (call $fungi_checked_sub_i32 (i32.const 2147483647) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $whole (i32.div_s (local.get $p0) (local.get $p1)))
    (local.set $rem (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $rem) (i32.const 0))
      (then
        (return (local.get $whole))
      )
    )
    (call $fungi_checked_add_i32 (local.get $whole) (i32.const 1))
  )
  (export "allocationLifecyclePages" (func $allocationLifecyclePages))

  ;; pure flow: allocationLifecycleReserveK3
  (func $allocationLifecycleReserveK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    (local $pages i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $pages (call $allocationLifecyclePages (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $pages) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p6) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p7) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p8) (local.get $p7))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p9) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $pages) (call $fungi_checked_sub_i32 (local.get $p3) (local.get $p2)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "allocationLifecycleReserveK3" (func $allocationLifecycleReserveK3))

  ;; pure flow: allocationLifecycleFrom
  (func $allocationLifecycleFrom (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p2))
      )
    )
    (i32.const -1)
  )
  (export "allocationLifecycleFrom" (func $allocationLifecycleFrom))

  ;; pure flow: allocationLifecycleQuarantine
  (func $allocationLifecycleQuarantine (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 4))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "allocationLifecycleQuarantine" (func $allocationLifecycleQuarantine))

  ;; pure flow: allocationLifecycleNext
  (func $allocationLifecycleNext (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 0) (i32.const 1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 1) (i32.const 6)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 6) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 2) (i32.const 7)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 7) (i32.const 2)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 2) (i32.const 3)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 3) (i32.const 5)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 1) (i32.const 5)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (call $allocationLifecycleQuarantine (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (call $allocationLifecycleFrom (local.get $p1) (i32.const 1) (i32.const 2)))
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
  (export "allocationLifecycleNext" (func $allocationLifecycleNext))

  ;; pure flow: allocationLifecycleTransitionK3
  (func $allocationLifecycleTransitionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $next i32)
    (local $ledger i32)
    (local $caller i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $next (call $allocationLifecycleNext (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $next) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (local.get $next))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $ledger (call $allocationLifecycleEvidenceK3 (local.get $p3) (local.get $p5)))
    (local.set $caller (call $allocationLifecycleEvidenceK3 (local.get $p4) (local.get $p6)))
    (call $allocationLifecycleEvidenceK3 (local.get $ledger) (local.get $caller))
  )
  (export "allocationLifecycleTransitionK3" (func $allocationLifecycleTransitionK3))

  ;; pure flow: allocationLifecycleBindK3
  (func $allocationLifecycleBindK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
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
    (if (i32.ne (local.get $p2) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "allocationLifecycleBindK3" (func $allocationLifecycleBindK3))

  ;; pure flow: allocationLifecycleWorkerK3
  (func $allocationLifecycleWorkerK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $base i32)
    (local $erased i32)
    (local $freed i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $base (call $allocationLifecycleEvidenceK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $p6) (i32.const 3))
      (then
        (return (local.get $base))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const 5))
      (then
        (return (local.get $base))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const 7))
      (then
        (local.set $erased (call $allocationLifecycleEvidenceK3 (local.get $p2) (local.get $p3)))
        (local.set $freed (call $allocationLifecycleEvidenceK3 (local.get $p4) (local.get $p5)))
        (return (call $allocationLifecycleEvidenceK3 (local.get $base) (call $allocationLifecycleEvidenceK3 (local.get $erased) (local.get $freed))))
      )
    )
    (i32.const -1)
  )
  (export "allocationLifecycleWorkerK3" (func $allocationLifecycleWorkerK3))

  ;; pure flow: allocationLifecycleRestart
  (func $allocationLifecycleRestart (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 4))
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
        (return (i32.const 4))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 4))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "allocationLifecycleRestart" (func $allocationLifecycleRestart))

  ;; pure flow: allocationLifecycleOwnerNext
  (func $allocationLifecycleOwnerNext (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $allocationLifecycleTransitionK3 (i32.const 10) (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 1) (i32.const 1) (local.get $p2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $allocationLifecycleTransitionK3 (i32.const 6) (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 1) (i32.const 1) (local.get $p2)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 4))
      (then
        (return (call $allocationLifecycleTransitionK3 (i32.const 9) (local.get $p0) (local.get $p1) (i32.const 1) (i32.const 1) (i32.const 1) (i32.const 1)))
      )
      (else
    (if (i32.eq (local.get $p1) (i32.const 5))
      (then
        (return (call $allocationLifecycleOwnerReleaseK3 (local.get $p0) (local.get $p2)))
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
  (export "allocationLifecycleOwnerNext" (func $allocationLifecycleOwnerNext))

  ;; pure flow: allocationLifecycleOwnerReleaseK3
  (func $allocationLifecycleOwnerReleaseK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $allocationLifecycleTransitionK3 (i32.const 8) (local.get $p0) (i32.const 5) (i32.const 1) (i32.const 1) (i32.const 1) (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $allocationLifecycleTransitionK3 (i32.const 7) (local.get $p0) (i32.const 5) (i32.const 1) (i32.const 1) (i32.const 1) (local.get $p1)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "allocationLifecycleOwnerReleaseK3" (func $allocationLifecycleOwnerReleaseK3))

)