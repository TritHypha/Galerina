(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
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

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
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

  ;; pure flow: datadatabaseContractAdmissionK3
  (func $datadatabaseContractAdmissionK3 (param $p0 i32) (result i32)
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
  (export "datadatabaseContractAdmissionK3" (func $datadatabaseContractAdmissionK3))

  ;; pure flow: vAndK3
  (func $vAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isK3Verdict (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
  (export "vAndK3" (func $vAndK3))

  ;; pure flow: isNonNegativeSafeI64K3
  (func $isNonNegativeSafeI64K3 (param $p0 i32) (param $p1 i64) (result i32)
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

  ;; pure flow: redactionHookOutcome
  (func $redactionHookOutcome (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.eq (call $isK3Verdict (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 3)
  )
  (export "redactionHookOutcome" (func $redactionHookOutcome))

  ;; pure flow: classificationHookOutcome
  (func $classificationHookOutcome (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 3)
  )
  (export "classificationHookOutcome" (func $classificationHookOutcome))

  ;; pure flow: optionalRefValidK3
  (func $optionalRefValidK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "optionalRefValidK3" (func $optionalRefValidK3))

  ;; pure flow: schemaVersionMatchK3
  (func $schemaVersionMatchK3 (param $p0 i32) (result i32)
    (call $conditionVerdictK3 (local.get $p0))
  )
  (export "schemaVersionMatchK3" (func $schemaVersionMatchK3))

  ;; pure flow: rowCountMatchK3
  (func $rowCountMatchK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (result i32)
    (local $vExp i32)
    (local $vRes i32)
    (local.set $vExp (call $isNonNegativeSafeI64K3 (local.get $p0) (local.get $p1)))
    (if (i32.ne (local.get $vExp) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $vRes (call $isNonNegativeSafeI64K3 (local.get $p2) (local.get $p3)))
    (if (i32.ne (local.get $vRes) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.eq (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rowCountMatchK3" (func $rowCountMatchK3))

  ;; pure flow: deriveExportReportOutcome
  (func $deriveExportReportOutcome (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i64) (param $p4 i32) (param $p5 i64) (result i32)
    (local $vTbl i32)
    (local $vVer i32)
    (local $vFail i32)
    (local $remaining i64)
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

)