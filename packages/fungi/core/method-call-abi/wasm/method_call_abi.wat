(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: mcaExitK3
  (func $mcaExitK3 (param $p0 i32) (result i32)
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
  (export "mcaExitK3" (func $mcaExitK3))

  ;; pure flow: mcaAndK3
  (func $mcaAndK3 (param $p0 i32) (param $p1 i32) (result i32)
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
  (export "mcaAndK3" (func $mcaAndK3))

  ;; pure flow: mcaMethodTierPickK3
  (func $mcaMethodTierPickK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
                            (if (i32.gt_s (local.get $p1) (i32.const 0))
                              (then
                                (return (if (result i32) (i32.eq (local.get $p1) (i32.const 1))
                                  (then (i32.const 1))
                                  (else (i32.const -1))
                                ))
                              )
                              (else
                                (if (i32.gt_s (local.get $p2) (i32.const 0))
                                  (then
                                    (return (if (result i32) (i32.eq (local.get $p2) (i32.const 1))
                                      (then (i32.const 1))
                                      (else (i32.const -1))
                                    ))
                                  )
                                  (else
                                    (if (i32.gt_s (local.get $p3) (i32.const 0))
                                      (then
                                        (return (if (result i32) (i32.eq (local.get $p3) (i32.const 1))
                                          (then (i32.const 1))
                                          (else (i32.const -1))
                                        ))
                                      )
                                      (else
                                        (if (i32.gt_s (local.get $p4) (i32.const 0))
                                          (then
                                            (return (if (result i32) (i32.eq (local.get $p4) (i32.const 1))
                                              (then (i32.const 1))
                                              (else (i32.const -1))
                                            ))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "mcaMethodTierPickK3" (func $mcaMethodTierPickK3))

  ;; pure flow: mcaSelectedMethodTier
  (func $mcaSelectedMethodTier (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
                            (if (i32.gt_s (local.get $p1) (i32.const 0))
                              (then
                                (return (if (result i32) (i32.eq (local.get $p1) (i32.const 1))
                                  (then (i32.const 1))
                                  (else (i32.const -1))
                                ))
                              )
                              (else
                                (if (i32.gt_s (local.get $p2) (i32.const 0))
                                  (then
                                    (return (if (result i32) (i32.eq (local.get $p2) (i32.const 1))
                                      (then (i32.const 2))
                                      (else (i32.const -1))
                                    ))
                                  )
                                  (else
                                    (if (i32.gt_s (local.get $p3) (i32.const 0))
                                      (then
                                        (return (if (result i32) (i32.eq (local.get $p3) (i32.const 1))
                                          (then (i32.const 3))
                                          (else (i32.const -1))
                                        ))
                                      )
                                      (else
                                        (if (i32.gt_s (local.get $p4) (i32.const 0))
                                          (then
                                            (return (if (result i32) (i32.eq (local.get $p4) (i32.const 1))
                                              (then (i32.const 4))
                                              (else (i32.const -1))
                                            ))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "mcaSelectedMethodTier" (func $mcaSelectedMethodTier))

  ;; pure flow: mcaCallArityK3
  (func $mcaCallArityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.gt_s (local.get $p2) (i32.const 256))
          (then
            (return (i32.const -1))
          )
          (else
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
                    (if (i32.gt_s (local.get $p0) (local.get $p2))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.gt_s (local.get $p1) (local.get $p2))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (return (if (result i32) (i32.eq (local.get $p0) (local.get $p1))
                              (then (i32.const 1))
                              (else (i32.const -1))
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
  (export "mcaCallArityK3" (func $mcaCallArityK3))

  ;; pure flow: mcaParamConventionK3
  (func $mcaParamConventionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.gt_s (local.get $p0) (i32.const 3))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.lt_s (local.get $p1) (i32.const 0))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.gt_s (local.get $p1) (i32.const 3))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.eq (local.get $p0) (i32.const 0))
                      (then
                        (return (i32.const 0))
                      )
                      (else
                        (if (i32.eq (local.get $p1) (i32.const 0))
                          (then
                            (return (i32.const 0))
                          )
                          (else
                            (return (if (result i32) (i32.eq (local.get $p0) (local.get $p1))
                              (then (i32.const 1))
                              (else (i32.const -1))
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
  (export "mcaParamConventionK3" (func $mcaParamConventionK3))

  ;; pure flow: mcaReturnTypeK3
  (func $mcaReturnTypeK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
      (else
        (if (i32.gt_s (local.get $p0) (i32.const 1))
          (then
            (return (i32.const -1))
          )
          (else
            (if (i32.lt_s (local.get $p1) (i32.const 0))
              (then
                (return (i32.const -1))
              )
              (else
                (if (i32.gt_s (local.get $p1) (i32.const 1))
                  (then
                    (return (i32.const -1))
                  )
                  (else
                    (if (i32.lt_s (local.get $p2) (i32.const -1))
                      (then
                        (return (i32.const -1))
                      )
                      (else
                        (if (i32.gt_s (local.get $p2) (i32.const 1))
                          (then
                            (return (i32.const -1))
                          )
                          (else
                            (if (i32.eq (local.get $p0) (i32.const 0))
                              (then
                                (return (i32.const 0))
                              )
                              (else
                                (if (i32.eq (local.get $p1) (i32.const 0))
                                  (then
                                    (return (i32.const 0))
                                  )
                                  (else
                                    (if (i32.eq (local.get $p2) (i32.const 1))
                                      (then
                                        (return (i32.const 1))
                                      )
                                      (else
                                    (if (i32.eq (local.get $p2) (i32.const 0))
                                      (then
                                        (return (i32.const 0))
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
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "mcaReturnTypeK3" (func $mcaReturnTypeK3))

  ;; pure flow: mcaCallSiteAbiK3
  (func $mcaCallSiteAbiK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local.set $a (call $mcaAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $mcaAndK3 (local.get $p2) (local.get $p3)))
    (call $mcaAndK3 (local.get $a) (local.get $b))
  )
  (export "mcaCallSiteAbiK3" (func $mcaCallSiteAbiK3))

  ;; pure flow: mcaProductionLinkGateK3
  (func $mcaProductionLinkGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (if (result i32) (i32.lt_s (local.get $p1) (i32.const 0))
      (then (i32.const -1))
      (else (block (result i32)
      (local.set $a (call $mcaAndK3 (local.get $p0) (local.get $p2)))
      (call $mcaAndK3 (local.get $a) (local.get $p3))
    ))
    )
  )
  (export "mcaProductionLinkGateK3" (func $mcaProductionLinkGateK3))

)