(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: nabExitK3
  (func $nabExitK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabExitK3" (func $nabExitK3))

  ;; pure flow: nabAndK3
  (func $nabAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.gt_s (local.get $p0) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.lt_s (local.get $p1) (i32.const -1))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.gt_s (local.get $p1) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.eq (local.get $p0) (i32.const -1))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.eq (local.get $p1) (i32.const -1))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (if (i32.eq (local.get $p0) (i32.const 0))
                              (then
                                (return (i32.const 0))
                              )
                              (else
                                (return (if (result i32) (i32.eq (local.get $p1) (i32.const 0))
                                  (then (i32.const 0))
                                  (else (i32.const 1))
                                ))
                              )
                            )
                          )
                        )
                      )
                    )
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
  (export "nabAndK3" (func $nabAndK3))

  ;; pure flow: nabSubsetOpGateK3
  (func $nabSubsetOpGateK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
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
  (export "nabSubsetOpGateK3" (func $nabSubsetOpGateK3))

  ;; pure flow: nabFuelChargeK3
  (func $nabFuelChargeK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.le_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
          (else
            (return (if (result i32) (i32.gt_s (local.get $p1) (local.get $p0))
              (then (i32.const 0))
              (else (i32.const 1))
            ))
          )
        )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabFuelChargeK3" (func $nabFuelChargeK3))

  ;; pure flow: nabOverflowGateK3
  (func $nabOverflowGateK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabOverflowGateK3" (func $nabOverflowGateK3))

  ;; pure flow: nabTrampolineBoundaryK3
  (func $nabTrampolineBoundaryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.ne (local.get $p2) (i32.const 1))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.ne (local.get $p3) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.le_s (local.get $p5) (i32.const 0))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.le_s (local.get $p4) (i32.const 0))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (if (i32.gt_s (local.get $p4) (local.get $p5))
                              (then
                                (return (i32.const -1))
                              )
                              (else
                                (if (i32.le_s (local.get $p7) (i32.const 0))
                                  (then
                                    (return (i32.const -1))
                                  )
                                  (else
                                    (if (i32.le_s (local.get $p6) (i32.const 0))
                                      (then
                                        (return (i32.const -1))
                                      )
                                      (else
                                        (return (if (result i32) (i32.gt_s (local.get $p6) (local.get $p7))
                                          (then (i32.const -1))
                                          (else (i32.const 1))
                                        ))
                                      )
                                    )
                                  )
                                )
                              )
                            )
                          )
                        )
                      )
                    )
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
  (export "nabTrampolineBoundaryK3" (func $nabTrampolineBoundaryK3))

  ;; pure flow: nabReproNativeBuildK3
  (func $nabReproNativeBuildK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (result i32) (i32.le_s (local.get $p2) (i32.const 0))
      (then (i32.const -1))
      (else (call $nabAndK3 (local.get $p0) (local.get $p1)))
    )
  )
  (export "nabReproNativeBuildK3" (func $nabReproNativeBuildK3))

  ;; pure flow: nabThreeWayParityK3
  (func $nabThreeWayParityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.lt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.lt_s (local.get $p2) (i32.const 0))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.lt_s (local.get $p3) (i32.const 0))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.lt_s (local.get $p4) (i32.const 0))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.lt_s (local.get $p5) (i32.const 0))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (if (i32.gt_s (local.get $p1) (i32.const 0))
                              (then
                                (return (i32.const -1))
                              )
                              (else
                                (if (i32.gt_s (local.get $p2) (i32.const 0))
                                  (then
                                    (return (i32.const -1))
                                  )
                                  (else
                                    (if (i32.gt_s (local.get $p3) (i32.const 0))
                                      (then
                                        (return (i32.const -1))
                                      )
                                      (else
                                        (if (i32.gt_s (local.get $p4) (i32.const 0))
                                          (then
                                            (return (i32.const -1))
                                          )
                                          (else
                                            (if (i32.gt_s (local.get $p5) (i32.const 0))
                                              (then
                                                (return (i32.const -1))
                                              )
                                              (else
                                                (return (if (result i32) (i32.eq (local.get $p0) (i32.const 0))
                                                  (then (i32.const 0))
                                                  (else (i32.const 1))
                                                ))
                                              )
                                            )
                                          )
                                        )
                                      )
                                    )
                                  )
                                )
                              )
                            )
                          )
                        )
                      )
                    )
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
  (export "nabThreeWayParityK3" (func $nabThreeWayParityK3))

  ;; pure flow: nabVerifiedUnitGateK3
  (func $nabVerifiedUnitGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
        (if (i32.ne (local.get $p0) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.ne (local.get $p1) (i32.const 1))
              (then
                (return (i32.const -1))
              )
              (else
                (return (if (result i32) (i32.ne (local.get $p2) (i32.const 1))
                  (then (i32.const -1))
                  (else (call $nabAndK3 (i32.const 1) (local.get $p3)))
                ))
              )
            )
          )
        )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabVerifiedUnitGateK3" (func $nabVerifiedUnitGateK3))

  ;; pure flow: nabNativeSelfVerifyGateK3
  (func $nabNativeSelfVerifyGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
        (if (i32.ne (local.get $p0) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.ne (local.get $p1) (i32.const 1))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.ne (local.get $p2) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.ne (local.get $p3) (i32.const 1))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.ne (local.get $p4) (i32.const 1))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (return (if (result i32) (i32.ne (local.get $p5) (i32.const 1))
                              (then (i32.const -1))
                              (else (call $nabAndK3 (i32.const 1) (local.get $p6)))
                            ))
                          )
                        )
                      )
                    )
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
  (export "nabNativeSelfVerifyGateK3" (func $nabNativeSelfVerifyGateK3))

  ;; pure flow: nabSecretTaintGateK3
  (func $nabSecretTaintGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
        (if (i32.ne (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.eq (local.get $p0) (i32.const 0))
              (then
                (return (i32.const 1))
              )
              (else
                (if (i32.ne (local.get $p0) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.ne (local.get $p2) (i32.const 0))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (return (if (result i32) (i32.ne (local.get $p3) (i32.const 0))
                          (then (i32.const -1))
                          (else (i32.const 1))
                        ))
                      )
                    )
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
  (export "nabSecretTaintGateK3" (func $nabSecretTaintGateK3))

  ;; pure flow: nabSecretScrubGateK3
  (func $nabSecretScrubGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
        (if (i32.ne (local.get $p0) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.le_s (local.get $p1) (i32.const 0))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.lt_s (local.get $p3) (i32.const 3))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (return (if (result i32) (i32.lt_s (local.get $p2) (local.get $p3))
                      (then (i32.const -1))
                      (else (call $nabAndK3 (i32.const 1) (local.get $p4)))
                    ))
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
  (export "nabSecretScrubGateK3" (func $nabSecretScrubGateK3))

  ;; pure flow: nabSlice89AdmissionK3
  (func $nabSlice89AdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $nabAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $nabAndK3 (local.get $a) (local.get $b)))
    (call $nabAndK3 (local.get $ab) (local.get $p4))
  )
  (export "nabSlice89AdmissionK3" (func $nabSlice89AdmissionK3))

  ;; pure flow: nabSlice90AdmissionK3
  (func $nabSlice90AdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local.set $a (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $nabAndK3 (local.get $p2) (local.get $p3)))
    (call $nabAndK3 (local.get $a) (local.get $b))
  )
  (export "nabSlice90AdmissionK3" (func $nabSlice90AdmissionK3))

)