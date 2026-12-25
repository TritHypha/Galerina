(module
  (memory 2 2048)
  (export "memory" (memory 0))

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

  ;; pure flow: policyPriorityK3
  (func $policyPriorityK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "policyPriorityK3" (func $policyPriorityK3))

  ;; pure flow: effectivePolicyConsistencyK3
  (func $effectivePolicyConsistencyK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "effectivePolicyConsistencyK3" (func $effectivePolicyConsistencyK3))

  ;; pure flow: policyConflictConsistencyK3
  (func $policyConflictConsistencyK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "policyConflictConsistencyK3" (func $policyConflictConsistencyK3))

  ;; pure flow: cryptoInventoryUseRefusalCode
  (func $cryptoInventoryUseRefusalCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (if (i32.ne (local.get $p1) (i32.const 3))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 2))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p4) (i32.const 0))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p0))
      (then
        (if (i32.ne (local.get $p1) (i32.const 4))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 5))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (if (i32.ne (local.get $p4) (i32.const 0))
              (then
                (return (i32.const 6))
              )
            )
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.eq (local.get $p4) (i32.const 0))
              (then
                (return (i32.const 7))
              )
            )
            (return (i32.const 0))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.ne (local.get $p4) (i32.const 0))
          (then
            (return (i32.const 6))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.eq (local.get $p4) (i32.const 0))
          (then
            (return (i32.const 7))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "cryptoInventoryUseRefusalCode" (func $cryptoInventoryUseRefusalCode))

  ;; pure flow: cryptoInventoryUseK3
  (func $cryptoInventoryUseK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $r i32)
    (local.set $r (call $cryptoInventoryUseRefusalCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
    (if (i32.eq (local.get $r) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $r) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "cryptoInventoryUseK3" (func $cryptoInventoryUseK3))

  ;; pure flow: cryptoReadinessConsistencyK3
  (func $cryptoReadinessConsistencyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "cryptoReadinessConsistencyK3" (func $cryptoReadinessConsistencyK3))

  ;; pure flow: owaspCweEntryRefusalCode
  (func $owaspCweEntryRefusalCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "owaspCweEntryRefusalCode" (func $owaspCweEntryRefusalCode))

  ;; pure flow: owaspCweEntryK3
  (func $owaspCweEntryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $r i32)
    (local.set $r (call $owaspCweEntryRefusalCode (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.eq (local.get $r) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $r) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "owaspCweEntryK3" (func $owaspCweEntryK3))

  ;; pure flow: secureRandomExampleRefusalCode
  (func $secureRandomExampleRefusalCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.ne (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.ne (local.get $p3) (i32.const 1))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.ne (local.get $p4) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "secureRandomExampleRefusalCode" (func $secureRandomExampleRefusalCode))

  ;; pure flow: secureRandomExampleK3
  (func $secureRandomExampleK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $r i32)
    (local.set $r (call $secureRandomExampleRefusalCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
    (if (i32.eq (local.get $r) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $r) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "secureRandomExampleK3" (func $secureRandomExampleK3))

)