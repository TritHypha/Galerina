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

  ;; pure flow: webhookSecretLenVerdictK3
  (func $webhookSecretLenVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "webhookSecretLenVerdictK3" (func $webhookSecretLenVerdictK3))

  ;; pure flow: webhookMaxAgeVerdictK3
  (func $webhookMaxAgeVerdictK3 (param $p0 i32) (result i32)
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 600))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "webhookMaxAgeVerdictK3" (func $webhookMaxAgeVerdictK3))

  ;; pure flow: webhookPayloadLenVerdictK3
  (func $webhookPayloadLenVerdictK3 (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1048576))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "webhookPayloadLenVerdictK3" (func $webhookPayloadLenVerdictK3))

  ;; pure flow: webhookTimestampDecision
  (func $webhookTimestampDecision (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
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
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.le_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 600))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "webhookTimestampDecision" (func $webhookTimestampDecision))

  ;; pure flow: webhookReplayVerdictK3
  (func $webhookReplayVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "webhookReplayVerdictK3" (func $webhookReplayVerdictK3))

  ;; pure flow: webhookAdmissionVerdictK3
  (func $webhookAdmissionVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (call $isK3Verdict (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Verdict (local.get $p3)) (i32.const 0))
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
    (if (i32.eq (local.get $p2) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const -1))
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
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "webhookAdmissionVerdictK3" (func $webhookAdmissionVerdictK3))

)