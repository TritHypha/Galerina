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

  ;; pure flow: liAndK3
  (func $liAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "liAndK3" (func $liAndK3))

  ;; pure flow: liIntervalK3
  (func $liIntervalK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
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
  (export "liIntervalK3" (func $liIntervalK3))

  ;; pure flow: liStepK3
  (func $liStepK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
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
  (export "liStepK3" (func $liStepK3))

  ;; pure flow: liStabilityK3
  (func $liStabilityK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $liAndK3 (local.get $p0) (local.get $p1))
  )
  (export "liStabilityK3" (func $liStabilityK3))

  ;; pure flow: liDistance
  (func $liDistance (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $ascendingDistance i32)
    (local $descendingDistance i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.ge_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 0))
          )
        )
        (local.set $ascendingDistance (call $fungi_checked_sub_i32 (local.get $p2) (local.get $p1)))
        (return (local.get $ascendingDistance))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.le_s (local.get $p1) (local.get $p2))
          (then
            (return (i32.const 0))
          )
        )
        (local.set $descendingDistance (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p2)))
        (return (local.get $descendingDistance))
      )
    )
    (i32.const 2147483647)
  )
  (export "liDistance" (func $liDistance))

  ;; pure flow: liTrips
  (func $liTrips (param $p0 i32) (param $p1 i32) (result i32)
    (local $quotient i32)
    (local $remainder i32)
    (local $rounded i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $quotient (i32.div_s (local.get $p0) (local.get $p1)))
    (local.set $remainder (i32.rem_s (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $remainder) (i32.const 0))
      (then
        (return (local.get $quotient))
      )
    )
    (local.set $rounded (call $fungi_checked_add_i32 (local.get $quotient) (i32.const 1)))
    (local.get $rounded)
  )
  (export "liTrips" (func $liTrips))

  ;; pure flow: liIndexBound
  (func $liIndexBound (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $upperAscending i32)
    (local $lowerDescending i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (call $liDistance (local.get $p0) (local.get $p2) (local.get $p3)) (i32.const 2147483647))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (call $liDistance (local.get $p0) (local.get $p2) (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (local.get $p2))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (local.set $upperAscending (call $fungi_checked_sub_i32 (local.get $p3) (i32.const 1)))
            (return (local.get $upperAscending))
          )
        )
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (local.set $lowerDescending (call $fungi_checked_add_i32 (local.get $p3) (i32.const 1)))
        (return (local.get $lowerDescending))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (local.get $p2))
      )
    )
    (i32.const 2147483647)
  )
  (export "liIndexBound" (func $liIndexBound))

  ;; pure flow: liTerminal
  (func $liTerminal (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $distance i32)
    (local $upperTerminal i32)
    (local $lowerTerminal i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $distance (call $liDistance (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $distance) (i32.const 2147483647))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $distance) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (local.set $upperTerminal (call $fungi_checked_add_i32 (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1)) (local.get $p3)))
        (return (local.get $upperTerminal))
      )
    )
    (local.set $lowerTerminal (call $fungi_checked_sub_i32 (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)) (local.get $p3)))
    (local.get $lowerTerminal)
  )
  (export "liTerminal" (func $liTerminal))

  ;; pure flow: liMergeTerminal
  (func $liMergeTerminal (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p1) (local.get $p2))
          (then
            (return (local.get $p1))
          )
        )
        (return (local.get $p2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.lt_s (local.get $p1) (local.get $p2))
          (then
            (return (local.get $p1))
          )
        )
        (return (local.get $p2))
      )
    )
    (i32.const 2147483647)
  )
  (export "liMergeTerminal" (func $liMergeTerminal))

  ;; pure flow: liEqualK3
  (func $liEqualK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 2147483647))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "liEqualK3" (func $liEqualK3))

  ;; pure flow: liAccessK3
  (func $liAccessK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $firstAccess i32)
    (local $lastAccess i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const -1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $firstAccess (call $fungi_checked_add_i32 (local.get $p1) (local.get $p3)))
    (local.set $lastAccess (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)))
    (if (i32.lt_s (local.get $firstAccess) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $lastAccess) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "liAccessK3" (func $liAccessK3))

  ;; pure flow: liFuelK3
  (func $liFuelK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "liFuelK3" (func $liFuelK3))

  ;; pure flow: liMemberK3
  (func $liMemberK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $liIntervalK3 (local.get $p1) (local.get $p2)) (i32.const 1))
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
  (export "liMemberK3" (func $liMemberK3))

  ;; pure flow: liEndpoint
  (func $liEndpoint (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $distance i32)
    (local $remainder i32)
    (local $exactAscending i32)
    (local $partialAscending i32)
    (local $exactDescending i32)
    (local $partialDescending i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (local.set $distance (call $liDistance (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $distance) (i32.const 2147483647))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $distance) (i32.const 0))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000))
      (then
        (return (i32.const 2147483647))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 2))
      (then
        (local.set $remainder (i32.rem_s (local.get $distance) (local.get $p3)))
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (if (i32.eq (local.get $remainder) (i32.const 0))
              (then
                (local.set $exactAscending (call $fungi_checked_sub_i32 (local.get $p2) (local.get $p3)))
                (return (local.get $exactAscending))
              )
            )
            (local.set $partialAscending (call $fungi_checked_sub_i32 (local.get $p2) (local.get $remainder)))
            (return (local.get $partialAscending))
          )
        )
        (if (i32.eq (local.get $remainder) (i32.const 0))
          (then
            (local.set $exactDescending (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3)))
            (return (local.get $exactDescending))
          )
        )
        (local.set $partialDescending (call $fungi_checked_add_i32 (local.get $p2) (local.get $remainder)))
        (return (local.get $partialDescending))
      )
    )
    (i32.const 2147483647)
  )
  (export "liEndpoint" (func $liEndpoint))

  ;; pure flow: liUnsafeAccessK3
  (func $liUnsafeAccessK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $accessed i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const -1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $accessed (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $accessed) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $accessed) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "liUnsafeAccessK3" (func $liUnsafeAccessK3))

  ;; pure flow: liUnsafeFuelK3
  (func $liUnsafeFuelK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $liFuelK3 (local.get $p0) (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "liUnsafeFuelK3" (func $liUnsafeFuelK3))

  ;; pure flow: liReleaseK3
  (func $liReleaseK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $liAndK3 (local.get $p0) (call $liAndK3 (local.get $p1) (call $liAndK3 (local.get $p2) (call $liAndK3 (local.get $p3) (local.get $p4)))))
  )
  (export "liReleaseK3" (func $liReleaseK3))

  ;; pure flow: liAdmitK3
  (func $liAdmitK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $liEvidenceK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $liRefuteK3 (local.get $p1)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "liAdmitK3" (func $liAdmitK3))

  ;; pure flow: liRefuteK3
  (func $liRefuteK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "liRefuteK3" (func $liRefuteK3))

  ;; pure flow: liEvidenceK3
  (func $liEvidenceK3 (param $p0 i32) (result i32)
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
  (export "liEvidenceK3" (func $liEvidenceK3))

  ;; pure flow: liExitK3
  (func $liExitK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "liExitK3" (func $liExitK3))

)