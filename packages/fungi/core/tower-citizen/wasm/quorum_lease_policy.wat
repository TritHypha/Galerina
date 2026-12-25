(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: quorumVerdictCode
  (func $quorumVerdictCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "quorumVerdictCode" (func $quorumVerdictCode))

  ;; pure flow: quorumReasonCode
  (func $quorumReasonCode (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "quorumReasonCode" (func $quorumReasonCode))

  ;; pure flow: leaseVerdictInt64
  (func $leaseVerdictInt64 (param $p0 i32) (param $p1 i64) (param $p2 i64) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i64.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "leaseVerdictInt64" (func $leaseVerdictInt64))

  ;; pure flow: leaseReasonCode
  (func $leaseReasonCode (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 2)
  )
  (export "leaseReasonCode" (func $leaseReasonCode))

)