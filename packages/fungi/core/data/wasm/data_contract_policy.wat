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

  ;; pure flow: isK3Verdict
  (func $isK3Verdict (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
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
  (export "isK3Verdict" (func $isK3Verdict))

  ;; pure flow: isStatusCodeDomain
  (func $isStatusCodeDomain (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const -1)) (then (i32.le_s (local.get $p0) (i32.const 3))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isStatusCodeDomain" (func $isStatusCodeDomain))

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

  ;; pure flow: dataContractAdmissionK3
  (func $dataContractAdmissionK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "dataContractAdmissionK3" (func $dataContractAdmissionK3))

  ;; pure flow: isPositiveSafeI64K3
  (func $isPositiveSafeI64K3 (param $p0 i32) (param $p1 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isPositiveSafeI64K3" (func $isPositiveSafeI64K3))

  ;; pure flow: isNonNegativeSafeI64K3
  (func $isNonNegativeSafeI64K3 (param $p0 i32) (param $p1 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.ge_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isNonNegativeSafeI64K3" (func $isNonNegativeSafeI64K3))

  ;; pure flow: addBitIf
  (func $addBitIf (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 255))
      (then
        (return (i32.const 255))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 128))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (local.get $p2)))
      )
    )
    (local.get $p0)
  )
  (export "addBitIf" (func $addBitIf))

  ;; pure flow: notVerifiedFlag
  (func $notVerifiedFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "notVerifiedFlag" (func $notVerifiedFlag))

  ;; pure flow: memoryLimitsViolationMask
  (func $memoryLimitsViolationMask (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (param $p4 i32) (param $p5 i64) (result i32)
    (local $vDoc i32)
    (local $vBuf i32)
    (local $vStr i32)
    (local $m0 i32)
    (local $m1 i32)
    (local $m2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $vDoc (call $isPositiveSafeI64K3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $vDoc) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $vBuf (call $isPositiveSafeI64K3 (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $vBuf) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $vStr (call $isPositiveSafeI64K3 (local.get $p4) (local.get $p5)))
    (if (i32.eq (local.get $vStr) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $m0 (call $addBitIf (i32.const 0) (call $notVerifiedFlag (local.get $vDoc)) (i32.const 1)))
    (local.set $m1 (call $addBitIf (local.get $m0) (call $notVerifiedFlag (local.get $vBuf)) (i32.const 2)))
    (local.set $m2 (call $addBitIf (local.get $m1) (call $notVerifiedFlag (local.get $vStr)) (i32.const 4)))
    (local.get $m2)
  )
  (export "memoryLimitsViolationMask" (func $memoryLimitsViolationMask))

  ;; pure flow: boundaryViolationMask
  (func $boundaryViolationMask (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $m0 i32)
    (local $m1 i32)
    (local $m2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $m0 (call $addBitIf (i32.const 0) (call $notVerifiedFlag (local.get $p0)) (i32.const 1)))
    (local.set $m1 (call $addBitIf (local.get $m0) (call $notVerifiedFlag (local.get $p1)) (i32.const 2)))
    (local.set $m2 (call $addBitIf (local.get $m1) (call $notVerifiedFlag (local.get $p2)) (i32.const 4)))
    (local.get $m2)
  )
  (export "boundaryViolationMask" (func $boundaryViolationMask))

  ;; pure flow: archiveIntegrityRefViolationMask
  (func $archiveIntegrityRefViolationMask (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $m0 i32)
    (local $m1 i32)
    (local $m2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $m0 (call $addBitIf (i32.const 0) (call $notVerifiedFlag (local.get $p0)) (i32.const 1)))
    (local.set $m1 (call $addBitIf (local.get $m0) (call $notVerifiedFlag (local.get $p1)) (i32.const 2)))
    (local.set $m2 (call $addBitIf (local.get $m1) (call $notVerifiedFlag (local.get $p2)) (i32.const 4)))
    (local.get $m2)
  )
  (export "archiveIntegrityRefViolationMask" (func $archiveIntegrityRefViolationMask))

  ;; pure flow: unknownProducerWarningFlag
  (func $unknownProducerWarningFlag (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "unknownProducerWarningFlag" (func $unknownProducerWarningFlag))

  ;; pure flow: invalidStatusFlag
  (func $invalidStatusFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 1)) (then (i32.le_s (local.get $p0) (i32.const 3))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "invalidStatusFlag" (func $invalidStatusFlag))

  ;; pure flow: statusContradictionFlag
  (func $statusContradictionFlag (param $p0 i32) (param $p1 i32) (param $p2 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i64.gt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "statusContradictionFlag" (func $statusContradictionFlag))

  ;; pure flow: unexplainedFailureFlag
  (func $unexplainedFailureFlag (param $p0 i32) (param $p1 i32) (param $p2 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.eq (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "unexplainedFailureFlag" (func $unexplainedFailureFlag))

  ;; pure flow: reportEntryViolationMask
  (func $reportEntryViolationMask (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i64) (param $p6 i32) (param $p7 i64) (result i32)
    (local $errValid i32)
    (local $warnValid i32)
    (local $m0 i32)
    (local $m1 i32)
    (local $m2 i32)
    (local $m3 i32)
    (local $m4 i32)
    (local $m5 i32)
    (local $m6 i32)
    (local $m7 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isStatusCodeDomain (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $errValid (call $isNonNegativeSafeI64K3 (local.get $p4) (local.get $p5)))
    (if (i32.eq (local.get $errValid) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $warnValid (call $isNonNegativeSafeI64K3 (local.get $p6) (local.get $p7)))
    (if (i32.eq (local.get $warnValid) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $m0 (call $addBitIf (i32.const 0) (call $notVerifiedFlag (local.get $p0)) (i32.const 1)))
    (local.set $m1 (call $addBitIf (local.get $m0) (call $notVerifiedFlag (local.get $p1)) (i32.const 2)))
    (local.set $m2 (call $addBitIf (local.get $m1) (call $unknownProducerWarningFlag (local.get $p1) (local.get $p2)) (i32.const 4)))
    (local.set $m3 (call $addBitIf (local.get $m2) (call $invalidStatusFlag (local.get $p3)) (i32.const 8)))
    (local.set $m4 (call $addBitIf (local.get $m3) (call $notVerifiedFlag (local.get $errValid)) (i32.const 16)))
    (local.set $m5 (call $addBitIf (local.get $m4) (call $notVerifiedFlag (local.get $warnValid)) (i32.const 32)))
    (local.set $m6 (call $addBitIf (local.get $m5) (call $statusContradictionFlag (local.get $p3) (local.get $errValid) (local.get $p5)) (i32.const 64)))
    (local.set $m7 (call $addBitIf (local.get $m6) (call $unexplainedFailureFlag (local.get $p3) (local.get $p4) (local.get $p5)) (i32.const 128)))
    (local.get $m7)
  )
  (export "reportEntryViolationMask" (func $reportEntryViolationMask))

  ;; pure flow: familyCoverageGapMask
  (func $familyCoverageGapMask (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (call $fungi_checked_sub_i32 (i32.const 127) (local.get $p0))
  )
  (export "familyCoverageGapMask" (func $familyCoverageGapMask))

  ;; pure flow: deriveFamilyOverallStatusCode
  (func $deriveFamilyOverallStatusCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "deriveFamilyOverallStatusCode" (func $deriveFamilyOverallStatusCode))

)