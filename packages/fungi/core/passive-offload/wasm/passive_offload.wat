(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; TS-freeze exception (owner-approved 2026-12-19): trap-reason register for fail-closed i32 overflow
  (global $__fungi_trap_reason (mut i32) (i32.const 0))
  (func $__fungi_trap_reason_get (result i32) (global.get $__fungi_trap_reason))
  (export "__fungi_trap_reason_get" (func $__fungi_trap_reason_get))
  (func $__fungi_trap_reason_clear (global.set $__fungi_trap_reason (i32.const 0)))
  (export "__fungi_trap_reason_clear" (func $__fungi_trap_reason_clear))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $b)) (i32.xor (local.get $a) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 2)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i64)
    (local.set $r (i64.mul (i64.extend_i32_s (local.get $a)) (i64.extend_i32_s (local.get $b))))
    ;; overflow iff the exact i64 product leaves [-2^31, 2^31-1]
    (if (i32.or (i64.lt_s (local.get $r) (i64.const -2147483648)) (i64.gt_s (local.get $r) (i64.const 2147483647))) (then (global.set $__fungi_trap_reason (i32.const 3)) unreachable))
    (i32.wrap_i64 (local.get $r)))

  ;; pure flow: selectComputeTier
  (func $selectComputeTier (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (param $p13 i32) (param $p14 i32) (param $p15 i32) (param $p16 i32) (result i32)
    (local $gpuSafeTempC i32)
    (local $taperRoomC i32)
    (local $gpuPowerScaled i32)
    (local $gpuPowerCapScaled i32)
    (local $gpuDoubleUs i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p13) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p13) (i32.const 115))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p14) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p14) (i32.const 60000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p15) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p15) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p16) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p16) (i32.const 2))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.eq (local.get $p15) (i32.const 0))
      (then
        (if (i32.ge_s (local.get $p13) (i32.const 75))
          (then
            (return (i32.const -10))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p4) (i32.const 1))
          (then
            (if (i32.eq (local.get $p16) (i32.const 1))
              (then
                (if (i32.ge_s (local.get $p1) (i32.const 200))
                  (then
                    (return (i32.const 1))
                  )
                )
              )
            )
            (if (i32.eq (local.get $p16) (i32.const 0))
              (then
                (if (i32.ge_s (local.get $p1) (i32.const 64))
                  (then
                    (return (i32.const 1))
                  )
                )
              )
            )
            (if (i32.eq (local.get $p16) (i32.const 2))
              (then
                (if (i32.ge_s (local.get $p1) (i32.const 256))
                  (then
                    (return (i32.const 1))
                  )
                )
              )
            )
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p7) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p7) (i32.const 115))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 40))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p8) (i32.const 115))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p9) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p9) (i32.const 2000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p10) (i32.const 1))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p10) (i32.const 2000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p11) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p11) (i32.const 100))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.lt_s (local.get $p12) (i32.const 0))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.gt_s (local.get $p12) (i32.const 1000000))
      (then
        (return (i32.const -11))
      )
    )
    (if (i32.ge_s (local.get $p13) (i32.const 75))
      (then
        (return (i32.const -10))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $gpuSafeTempC (call $fungi_checked_sub_i32 (local.get $p8) (i32.const 15)))
    (local.set $taperRoomC (call $fungi_checked_sub_i32 (local.get $gpuSafeTempC) (i32.const 4)))
    (local.set $gpuPowerScaled (call $fungi_checked_mul_i32 (local.get $p9) (i32.const 100)))
    (local.set $gpuPowerCapScaled (call $fungi_checked_mul_i32 (local.get $p10) (i32.const 65)))
    (local.set $gpuDoubleUs (call $fungi_checked_mul_i32 (local.get $p3) (i32.const 2)))
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (if (i32.le_s (local.get $p14) (i32.const 2000))
          (then
            (if (i32.ge_s (local.get $taperRoomC) (i32.const 30))
              (then
                (if (i32.lt_s (local.get $p7) (i32.const 75))
                  (then
                    (if (i32.lt_s (local.get $p7) (local.get $gpuSafeTempC))
                      (then
                        (if (i32.le_s (local.get $gpuPowerScaled) (local.get $gpuPowerCapScaled))
                          (then
                            (if (i32.le_s (local.get $p11) (i32.const 65))
                              (then
                                (if (i32.eq (local.get $p12) (i32.const 0))
                                  (then
                                    (if (i32.gt_s (local.get $p2) (local.get $gpuDoubleUs))
                                      (then
                                        (if (i32.eq (local.get $p16) (i32.const 1))
                                          (then
                                            (if (i32.ge_s (local.get $p1) (i32.const 1000))
                                              (then
                                                (if (i32.eq (local.get $p0) (i32.const 2))
                                                  (then
                                                    (if (i32.eq (local.get $p6) (i32.const 1))
                                                      (then
                                                        (if (i32.ge_s (local.get $p1) (i32.const 50000))
                                                          (then
                                                            (return (i32.const 3))
                                                          )
                                                        )
                                                      )
                                                    )
                                                  )
                                                )
                                                (return (i32.const 2))
                                              )
                                            )
                                          )
                                        )
                                        (if (i32.eq (local.get $p16) (i32.const 0))
                                          (then
                                            (if (i32.ge_s (local.get $p1) (i32.const 1024))
                                              (then
                                                (return (i32.const 2))
                                              )
                                            )
                                          )
                                        )
                                        (if (i32.eq (local.get $p16) (i32.const 2))
                                          (then
                                            (if (i32.ge_s (local.get $p1) (i32.const 4096))
                                              (then
                                                (return (i32.const 2))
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
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (if (i32.eq (local.get $p16) (i32.const 1))
          (then
            (if (i32.ge_s (local.get $p1) (i32.const 200))
              (then
                (return (i32.const 1))
              )
            )
          )
        )
        (if (i32.eq (local.get $p16) (i32.const 0))
          (then
            (if (i32.ge_s (local.get $p1) (i32.const 64))
              (then
                (return (i32.const 1))
              )
            )
          )
        )
        (if (i32.eq (local.get $p16) (i32.const 2))
          (then
            (if (i32.ge_s (local.get $p1) (i32.const 256))
              (then
                (return (i32.const 1))
              )
            )
          )
        )
      )
    )
    (i32.const 0)
  )
  (export "selectComputeTier" (func $selectComputeTier))

  ;; pure flow: verifyOffloadResult
  (func $verifyOffloadResult (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (param $p13 i32) (param $p14 i32) (result i32)
    (local $gpuSafeTempC i32)
    (local $taperRoomC i32)
    (local $peakPowerScaled i32)
    (local $capPowerScaled i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 10000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1000000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 40))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p7) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p7) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p8) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p9) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p9) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p10) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p10) (i32.const 1000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p11) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p11) (i32.const 60000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p12) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p12) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p13) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p13) (i32.const 10000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p14) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p14) (i32.const 10000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (if (i32.lt_s (local.get $p4) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.ne (local.get $p3) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (if (i32.gt_s (local.get $p3) (local.get $p4))
          (then
            (return (i32.const -1))
          )
        )
      )
    )
    (local.set $gpuSafeTempC (call $fungi_checked_sub_i32 (local.get $p6) (i32.const 15)))
    (local.set $taperRoomC (call $fungi_checked_sub_i32 (local.get $gpuSafeTempC) (i32.const 4)))
    (if (i32.lt_s (local.get $taperRoomC) (i32.const 30))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p5) (i32.const 75))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p5) (local.get $gpuSafeTempC))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $peakPowerScaled (call $fungi_checked_mul_i32 (local.get $p7) (i32.const 100)))
    (local.set $capPowerScaled (call $fungi_checked_mul_i32 (local.get $p8) (i32.const 65)))
    (if (i32.gt_s (local.get $peakPowerScaled) (local.get $capPowerScaled))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p9) (i32.const 65))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p10) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p11) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p12) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p13) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p14) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p13) (local.get $p14))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p2) (local.get $p13))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "verifyOffloadResult" (func $verifyOffloadResult))

  ;; pure flow: computeEnergyIntensity10uJ
  (func $computeEnergyIntensity10uJ (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $energyTenUj i32)
    (local $intensity i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 20000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 100000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $energyTenUj (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (local.set $intensity (i32.div_s (local.get $energyTenUj) (local.get $p2)))
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (if (i32.eq (local.get $intensity) (i32.const 0))
          (then
            (return (i32.const 1))
          )
        )
      )
    )
    (local.get $intensity)
  )
  (export "computeEnergyIntensity10uJ" (func $computeEnergyIntensity10uJ))

  ;; pure flow: isValidEfficiencyInput
  (func $isValidEfficiencyInput (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 20000000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 20000000))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isValidEfficiencyInput" (func $isValidEfficiencyInput))

  ;; pure flow: computeEfficiencyGainPct
  (func $computeEfficiencyGainPct (param $p0 i32) (param $p1 i32) (result i32)
    (local $delta i32)
    (local $scaledDelta i32)
    (local $pct i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -999999))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 20000000))
      (then
        (return (i32.const -999999))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -999999))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 20000000))
      (then
        (return (i32.const -999999))
      )
    )
    (local.set $delta (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1)))
    (local.set $scaledDelta (call $fungi_checked_mul_i32 (local.get $delta) (i32.const 100)))
    (local.set $pct (i32.div_s (local.get $scaledDelta) (local.get $p0)))
    (if (i32.lt_s (local.get $pct) (i32.const -10000))
      (then
        (return (i32.const -10000))
      )
    )
    (local.get $pct)
  )
  (export "computeEfficiencyGainPct" (func $computeEfficiencyGainPct))

)