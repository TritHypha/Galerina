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

  ;; pure flow: nonNegativeInt64VerdictK3
  (func $nonNegativeInt64VerdictK3 (param $p0 i32) (param $p1 i64) (result i32)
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
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "nonNegativeInt64VerdictK3" (func $nonNegativeInt64VerdictK3))

  ;; pure flow: boundedCountInt64VerdictK3
  (func $boundedCountInt64VerdictK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "boundedCountInt64VerdictK3" (func $boundedCountInt64VerdictK3))

  ;; pure flow: boundedItemCountI64
  (func $boundedItemCountI64 (param $p0 i64) (param $p1 i64) (result i64)
    (if (i64.le_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const 0))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (i64.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "boundedItemCountI64" (func $boundedItemCountI64))

  ;; pure flow: truncatedItemCountI64
  (func $truncatedItemCountI64 (param $p0 i64) (param $p1 i64) (result i64)
    (if (i64.le_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const 0))
      )
    )
    (if (i64.le_s (local.get $p1) (i64.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (call $fungi_checked_sub_i64 (local.get $p0) (local.get $p1)))
      )
    )
    (i64.const 0)
  )
  (export "truncatedItemCountI64" (func $truncatedItemCountI64))

  ;; pure flow: consoleDumpDepthVerdictK3
  (func $consoleDumpDepthVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "consoleDumpDepthVerdictK3" (func $consoleDumpDepthVerdictK3))

  ;; pure flow: consoleDumpKeysVerdictK3
  (func $consoleDumpKeysVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "consoleDumpKeysVerdictK3" (func $consoleDumpKeysVerdictK3))

  ;; pure flow: consoleDumpBytesVerdictK3
  (func $consoleDumpBytesVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "consoleDumpBytesVerdictK3" (func $consoleDumpBytesVerdictK3))

  ;; pure flow: secretScanDepthVerdictK3
  (func $secretScanDepthVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "secretScanDepthVerdictK3" (func $secretScanDepthVerdictK3))

  ;; pure flow: reportStatusFromCountsCode
  (func $reportStatusFromCountsCode (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i64.gt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i64.gt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "reportStatusFromCountsCode" (func $reportStatusFromCountsCode))

)