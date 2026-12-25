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
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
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

  ;; pure flow: isPositiveFiniteK3
  (func $isPositiveFiniteK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (i32.const 1)
  )
  (export "isPositiveFiniteK3" (func $isPositiveFiniteK3))

  ;; pure flow: isZeroLengthK3
  (func $isZeroLengthK3 (param $p0 i32) (param $p1 i64) (result i32)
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
    (if (i64.eq (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isZeroLengthK3" (func $isZeroLengthK3))

  ;; pure flow: nextScanIndex
  (func $nextScanIndex (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 65536))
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
  (export "nextScanIndex" (func $nextScanIndex))

  ;; pure flow: deriveExportReportOutcome
  (func $deriveExportReportOutcome (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (param $p4 i32) (param $p5 i64) (result i32)
    (local $vTbl i32)
    (local $vVer i32)
    (local $vFail i32)
    (local $remaining i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $vTbl (call $isNonNegativeSafeI64K3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $vTbl) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vVer (call $isNonNegativeSafeI64K3 (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $vVer) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vFail (call $isNonNegativeSafeI64K3 (local.get $p4) (local.get $p5)))
    (if (i32.eq (local.get $vFail) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $vTbl) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $vVer) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $vFail) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i64.gt_s (local.get $p5) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $remaining (call $fungi_checked_sub_i64 (local.get $p1) (local.get $p5)))
    (if (i64.gt_s (local.get $p3) (local.get $remaining))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p5) (i64.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i64.gt_s (local.get $p1) (i64.const 0)) (then (i64.eq (local.get $p3) (local.get $p1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.gt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 3)
  )
  (export "deriveExportReportOutcome" (func $deriveExportReportOutcome))

  ;; pure flow: deriveRestoreReportOutcome
  (func $deriveRestoreReportOutcome (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (param $p4 i32) (param $p5 i64) (param $p6 i32) (param $p7 i64) (param $p8 i32) (param $p9 i64) (param $p10 i32) (result i32)
    (local $vTbl i32)
    (local $vVer i32)
    (local $vFail i32)
    (local $vExp i32)
    (local $vRes i32)
    (local $remaining i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p10)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vTbl (call $isNonNegativeSafeI64K3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $vTbl) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vVer (call $isNonNegativeSafeI64K3 (local.get $p2) (local.get $p3)))
    (if (i32.eq (local.get $vVer) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vFail (call $isNonNegativeSafeI64K3 (local.get $p4) (local.get $p5)))
    (if (i32.eq (local.get $vFail) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vExp (call $isNonNegativeSafeI64K3 (local.get $p6) (local.get $p7)))
    (if (i32.eq (local.get $vExp) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vRes (call $isNonNegativeSafeI64K3 (local.get $p8) (local.get $p9)))
    (if (i32.eq (local.get $vRes) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $vTbl) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $vVer) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $vFail) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $vExp) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i32.ne (local.get $vRes) (i32.const 1))
      (then
        (return (i32.const -2))
      )
    )
    (if (i64.gt_s (local.get $p5) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $remaining (call $fungi_checked_sub_i64 (local.get $p1) (local.get $p5)))
    (if (i64.gt_s (local.get $p3) (local.get $remaining))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.ne (local.get $p7) (local.get $p9))
      (then
        (return (i32.const 5))
      )
    )
    (if (i64.gt_s (local.get $p5) (i64.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p10) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i64.gt_s (local.get $p1) (i64.const 0)) (then (i64.eq (local.get $p3) (local.get $p1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.gt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 3)
  )
  (export "deriveRestoreReportOutcome" (func $deriveRestoreReportOutcome))

  ;; pure flow: deriveReportStatusCode
  (func $deriveReportStatusCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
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
  (export "deriveReportStatusCode" (func $deriveReportStatusCode))

)