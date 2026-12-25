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

  ;; pure flow: permitDataK3
  (func $permitDataK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "permitDataK3" (func $permitDataK3))

  ;; pure flow: fsmTimeoutExpiredK3
  (func $fsmTimeoutExpiredK3 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    (local $elapsed i64)
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p4) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $elapsed (call $fungi_checked_sub_i64 (local.get $p2) (local.get $p3)))
    (if (i64.ge_s (local.get $elapsed) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "fsmTimeoutExpiredK3" (func $fsmTimeoutExpiredK3))

  ;; pure flow: fsmNextState
  (func $fsmNextState (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (if (i32.eq (local.get $p2) (i32.const -1))
          (then
            (return (i32.const 2))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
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
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (if (i32.eq (local.get $p0) (i32.const 1))
          (then
            (if (i32.eq (local.get $p3) (i32.const 1))
              (then
                (return (i32.const 2))
              )
            )
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 2))
      )
    )
    (i32.const 2)
  )
  (export "fsmNextState" (func $fsmNextState))

  ;; pure flow: fsmShouldEraseKeysK3
  (func $fsmShouldEraseKeysK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "fsmShouldEraseKeysK3" (func $fsmShouldEraseKeysK3))

)