(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_add_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $r)) (i64.xor (local.get $b) (local.get $r))) (i64.const 0)) (then unreachable))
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

  ;; pure flow: aiAuthorityRequestConsistencyK3
  (func $aiAuthorityRequestConsistencyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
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
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "aiAuthorityRequestConsistencyK3" (func $aiAuthorityRequestConsistencyK3))

  ;; pure flow: trustRootRefusalReason
  (func $trustRootRefusalReason (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "trustRootRefusalReason" (func $trustRootRefusalReason))

  ;; pure flow: trustRootModificationConsistencyK3
  (func $trustRootModificationConsistencyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $r i32)
    (local.set $r (call $trustRootRefusalReason (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "trustRootModificationConsistencyK3" (func $trustRootModificationConsistencyK3))

  ;; pure flow: capabilityGrantRefusalReason
  (func $capabilityGrantRefusalReason (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (if (i32.gt_s (local.get $p1) (i32.const 0))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const 0))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "capabilityGrantRefusalReason" (func $capabilityGrantRefusalReason))

  ;; pure flow: capabilityGrantReportConsistencyK3
  (func $capabilityGrantReportConsistencyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $r i32)
    (local.set $r (call $capabilityGrantRefusalReason (local.get $p0) (local.get $p1) (local.get $p2)))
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
  (export "capabilityGrantReportConsistencyK3" (func $capabilityGrantReportConsistencyK3))

  ;; pure flow: leaseEpochBoundsK3
  (func $leaseEpochBoundsK3 (param $p0 i64) (result i32)
    (local $halfMax i64)
    (local $maxEpoch i64)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $halfMax (i64.const 2051222400))
    (local.set $maxEpoch (call $fungi_checked_add_i64 (local.get $halfMax) (local.get $halfMax)))
    (if (i64.gt_s (local.get $p0) (local.get $maxEpoch))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "leaseEpochBoundsK3" (func $leaseEpochBoundsK3))

  ;; pure flow: leaseEpochOrderK3
  (func $leaseEpochOrderK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i32.ne (call $leaseEpochBoundsK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $leaseEpochBoundsK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "leaseEpochOrderK3" (func $leaseEpochOrderK3))

  ;; pure flow: capabilityLeaseRefusalReason
  (func $capabilityLeaseRefusalReason (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p3) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 3))
          )
        )
        (if (i32.eq (local.get $p3) (i32.const 1))
          (then
            (return (i32.const 4))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "capabilityLeaseRefusalReason" (func $capabilityLeaseRefusalReason))

  ;; pure flow: capabilityLeaseConsistencyK3
  (func $capabilityLeaseConsistencyK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $r i32)
    (local.set $r (call $capabilityLeaseRefusalReason (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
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
  (export "capabilityLeaseConsistencyK3" (func $capabilityLeaseConsistencyK3))

  ;; pure flow: capabilityAttenuationConsistencyK3
  (func $capabilityAttenuationConsistencyK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "capabilityAttenuationConsistencyK3" (func $capabilityAttenuationConsistencyK3))

  ;; pure flow: approverChainConsistencyK3
  (func $approverChainConsistencyK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "approverChainConsistencyK3" (func $approverChainConsistencyK3))

)