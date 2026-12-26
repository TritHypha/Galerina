(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: isValidK3Trit
  (func $isValidK3Trit (param $p0 i32) (result i32)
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
  (export "isValidK3Trit" (func $isValidK3Trit))

  ;; pure flow: composeK3And
  (func $composeK3And (param $p0 i32) (param $p1 i32) (result i32)
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const -1)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const -1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "composeK3And" (func $composeK3And))

  ;; pure flow: passiveEvidenceVerdictK3
  (func $passiveEvidenceVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isValidK3Trit (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.le_s (local.get $p5) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p5) (i32.const 100))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.eq (local.get $p6) (i32.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.lt_s (local.get $p4) (i32.const 0)))) (then (i32.const 1)) (else (i32.gt_s (local.get $p4) (i32.const 100))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "passiveEvidenceVerdictK3" (func $passiveEvidenceVerdictK3))

  ;; pure flow: executorLifecycleStateVerdictK3
  (func $executorLifecycleStateVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p3))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $p3))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "executorLifecycleStateVerdictK3" (func $executorLifecycleStateVerdictK3))

  ;; pure flow: passiveDispatchAdmissionVerdictK3
  (func $passiveDispatchAdmissionVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $ab i32)
    (local $cd i32)
    (local $abcd i32)
    (local.set $ab (call $composeK3And (local.get $p0) (local.get $p1)))
    (local.set $cd (call $composeK3And (local.get $p2) (local.get $p3)))
    (local.set $abcd (call $composeK3And (local.get $ab) (local.get $cd)))
    (call $composeK3And (local.get $abcd) (local.get $p4))
  )
  (export "passiveDispatchAdmissionVerdictK3" (func $passiveDispatchAdmissionVerdictK3))

  ;; pure flow: cryptoCallbackPreInvokeVerdictK3
  (func $cryptoCallbackPreInvokeVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p8)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isValidK3Trit (local.get $p9)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.le_s (local.get $p5) (i32.const 0)) (then (i32.const 1)) (else (i32.le_s (local.get $p7) (i32.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p9) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p8) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 0))))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.le_s (local.get $p4) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p4) (local.get $p5))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p6) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p6) (local.get $p7))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.eq (local.get $p9) (i32.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cryptoCallbackPreInvokeVerdictK3" (func $cryptoCallbackPreInvokeVerdictK3))

  ;; pure flow: cryptoCallbackPostInvokeVerdictK3
  (func $cryptoCallbackPostInvokeVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p5)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p8)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isValidK3Trit (local.get $p9)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p7) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p8) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p9) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p6) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p6) (local.get $p7))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.eq (local.get $p3) (i32.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p9) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cryptoCallbackPostInvokeVerdictK3" (func $cryptoCallbackPostInvokeVerdictK3))

  ;; pure flow: cryptoCallbackQuarantineAction
  (func $cryptoCallbackQuarantineAction (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.ne (call $isValidK3Trit (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (call $isBinaryFlag (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p4) (i32.const 0)) (then (i32.const 1)) (else (i32.eq (local.get $p1) (i32.const 1)))) (then (i32.const 1)) (else (i32.eq (local.get $p2) (i32.const 1))))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 0)) (then (i32.const 1)) (else (i32.eq (local.get $p0) (i32.const 0))))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "cryptoCallbackQuarantineAction" (func $cryptoCallbackQuarantineAction))

)