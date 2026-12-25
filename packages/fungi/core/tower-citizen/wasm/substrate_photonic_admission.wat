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

  ;; pure flow: effectiveEraseModelCode
  (func $effectiveEraseModelCode (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "effectiveEraseModelCode" (func $effectiveEraseModelCode))

  ;; pure flow: admitSubstrateWriteVerdictK3
  (func $admitSubstrateWriteVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "admitSubstrateWriteVerdictK3" (func $admitSubstrateWriteVerdictK3))

  ;; pure flow: admitStorageSubstrateGateCode
  (func $admitStorageSubstrateGateCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.ne (local.get $p6) (local.get $p7))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p8) (i32.const 1))
      (then
        (if (i32.ne (local.get $p7) (i32.const 1))
          (then
            (return (i32.const 8))
          )
        )
        (if (i32.ne (local.get $p9) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.eq (local.get $p10) (i32.const 1))
          (then
            (return (i32.const 10))
          )
        )
        (if (i32.ne (local.get $p11) (i32.const 1))
          (then
            (return (i32.const 11))
          )
        )
        (if (i32.ne (local.get $p12) (i32.const 1))
          (then
            (return (i32.const 12))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p7) (i32.const 1))
      (then
        (if (i32.ne (local.get $p9) (i32.const 1))
          (then
            (return (i32.const 9))
          )
        )
        (if (i32.eq (local.get $p10) (i32.const 1))
          (then
            (return (i32.const 10))
          )
        )
        (if (i32.ne (local.get $p11) (i32.const 1))
          (then
            (return (i32.const 11))
          )
        )
        (if (i32.ne (local.get $p12) (i32.const 1))
          (then
            (return (i32.const 12))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p11) (i32.const 1))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.ne (local.get $p12) (i32.const 1))
      (then
        (return (i32.const 12))
      )
    )
    (i32.const 0)
  )
  (export "admitStorageSubstrateGateCode" (func $admitStorageSubstrateGateCode))

  ;; pure flow: admitPhotonicConfigGateCode
  (func $admitPhotonicConfigGateCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.ne (local.get $p6) (i32.const 1))
      (then
        (return (i32.const 7))
      )
    )
    (if (i32.eq (local.get $p7) (i32.const 1))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.ne (local.get $p8) (i32.const 1))
      (then
        (return (i32.const 9))
      )
    )
    (if (i32.ne (local.get $p9) (i32.const 1))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.eq (local.get $p10) (i32.const 1))
      (then
        (return (i32.const 11))
      )
    )
    (if (i32.ne (local.get $p11) (i32.const 1))
      (then
        (return (i32.const 12))
      )
    )
    (if (i32.ne (local.get $p12) (i32.const 1))
      (then
        (return (i32.const 13))
      )
    )
    (i32.const 0)
  )
  (export "admitPhotonicConfigGateCode" (func $admitPhotonicConfigGateCode))

  ;; pure flow: registryRotationTriggerVerdict
  (func $registryRotationTriggerVerdict (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i64) (param $p5 i64) (result i32)
    (local $elapsed i64)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p3) (i64.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p4) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p5) (i64.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $elapsed (call $fungi_checked_sub_i64 (local.get $p1) (local.get $p2)))
    (if (i64.ge_s (local.get $elapsed) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.ge_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "registryRotationTriggerVerdict" (func $registryRotationTriggerVerdict))

)