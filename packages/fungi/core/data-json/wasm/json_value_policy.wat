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

  ;; pure flow: jsonTaintJoinK3
  (func $jsonTaintJoinK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "jsonTaintJoinK3" (func $jsonTaintJoinK3))

  ;; pure flow: jsonValueAdmissionK3
  (func $jsonValueAdmissionK3 (param $p0 i32) (result i32)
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
  (export "jsonValueAdmissionK3" (func $jsonValueAdmissionK3))

  ;; pure flow: maxEncodeDepth
  (func $maxEncodeDepth (result i32)
    (i32.const 64)
  )
  (export "maxEncodeDepth" (func $maxEncodeDepth))

  ;; pure flow: maxEncodeBytes
  (func $maxEncodeBytes (result i32)
    (i32.const 1048576)
  )
  (export "maxEncodeBytes" (func $maxEncodeBytes))

  ;; pure flow: maxEncodeNodes
  (func $maxEncodeNodes (result i32)
    (i32.const 100000)
  )
  (export "maxEncodeNodes" (func $maxEncodeNodes))

  ;; pure flow: parseDepthAdmissionK3
  (func $parseDepthAdmissionK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "parseDepthAdmissionK3" (func $parseDepthAdmissionK3))

  ;; pure flow: parseNodeBudgetAdmissionK3
  (func $parseNodeBudgetAdmissionK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "parseNodeBudgetAdmissionK3" (func $parseNodeBudgetAdmissionK3))

  ;; pure flow: parseDocumentBytesAdmissionK3
  (func $parseDocumentBytesAdmissionK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "parseDocumentBytesAdmissionK3" (func $parseDocumentBytesAdmissionK3))

  ;; pure flow: parseStringBytesAdmissionK3
  (func $parseStringBytesAdmissionK3 (param $p0 i64) (param $p1 i32) (param $p2 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "parseStringBytesAdmissionK3" (func $parseStringBytesAdmissionK3))

  ;; pure flow: documentFastPathClassify
  (func $documentFastPathClassify (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.le_s (local.get $p0) (i64.div_s (local.get $p1) (i64.const 3)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "documentFastPathClassify" (func $documentFastPathClassify))

  ;; pure flow: encodeDepthAdmissionK3
  (func $encodeDepthAdmissionK3 (param $p0 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (i64.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "encodeDepthAdmissionK3" (func $encodeDepthAdmissionK3))

  ;; pure flow: encodeNodeAdmissionK3
  (func $encodeNodeAdmissionK3 (param $p0 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (i64.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "encodeNodeAdmissionK3" (func $encodeNodeAdmissionK3))

  ;; pure flow: encodeByteBudgetTakeI64
  (func $encodeByteBudgetTakeI64 (param $p0 i64) (param $p1 i64) (result i64)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.gt_s (local.get $p0) (i64.const 1048576))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (i64.const -1))
      )
    )
    (call $fungi_checked_sub_i64 (local.get $p0) (local.get $p1))
  )
  (export "encodeByteBudgetTakeI64" (func $encodeByteBudgetTakeI64))

  ;; pure flow: encodeFinalOutputAdmissionK3
  (func $encodeFinalOutputAdmissionK3 (param $p0 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (i64.const 1048576))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "encodeFinalOutputAdmissionK3" (func $encodeFinalOutputAdmissionK3))

  ;; pure flow: encodeStringLowerBoundK3
  (func $encodeStringLowerBoundK3 (param $p0 i64) (param $p1 i64) (result i32)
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
    (if (i64.gt_s (local.get $p1) (i64.const 1048576))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p0) (call $fungi_checked_sub_i64 (local.get $p1) (i64.const 2)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "encodeStringLowerBoundK3" (func $encodeStringLowerBoundK3))

)