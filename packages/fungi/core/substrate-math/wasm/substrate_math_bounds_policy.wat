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

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "conditionVerdictK3" (func $conditionVerdictK3))

  ;; pure flow: maxNmrN
  (func $maxNmrN (result i32)
    (i32.const 1019)
  )
  (export "maxNmrN" (func $maxNmrN))

  ;; pure flow: probabilityInvalidK3
  (func $probabilityInvalidK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "probabilityInvalidK3" (func $probabilityInvalidK3))

  ;; pure flow: redundancyInvalidK3
  (func $redundancyInvalidK3 (param $p0 i32) (param $p1 i64) (result i32)
    (local $parity i64)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $parity (i64.rem_s (local.get $p1) (i64.const 2)))
    (if (i64.eq (local.get $parity) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.gt_s (local.get $p1) (i64.const 1019))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "redundancyInvalidK3" (func $redundancyInvalidK3))

  ;; pure flow: binomOutOfRangeK3
  (func $binomOutOfRangeK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "binomOutOfRangeK3" (func $binomOutOfRangeK3))

  ;; pure flow: binomTermCount
  (func $binomTermCount (param $p0 i64) (param $p1 i64) (result i64)
    (if (i64.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "binomTermCount" (func $binomTermCount))

  ;; pure flow: loopContinuesK3
  (func $loopContinuesK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "loopContinuesK3" (func $loopContinuesK3))

  ;; pure flow: inclusiveLoopContinuesK3
  (func $inclusiveLoopContinuesK3 (param $p0 i64) (param $p1 i64) (result i32)
    (if (i64.le_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "inclusiveLoopContinuesK3" (func $inclusiveLoopContinuesK3))

  ;; pure flow: nmrMajorityThreshold
  (func $nmrMajorityThreshold (param $p0 i64) (result i64)
    (local $next i64)
    (local $half i64)
    (local.set $next (call $fungi_checked_add_i64 (local.get $p0) (i64.const 1)))
    (local.set $half (i64.div_s (local.get $next) (i64.const 2)))
    (local.get $half)
  )
  (export "nmrMajorityThreshold" (func $nmrMajorityThreshold))

  ;; pure flow: clampChoiceK3
  (func $clampChoiceK3 (param $p0 i32) (param $p1 i32) (result i32)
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
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "clampChoiceK3" (func $clampChoiceK3))

  ;; pure flow: nonFiniteResultK3
  (func $nonFiniteResultK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "nonFiniteResultK3" (func $nonFiniteResultK3))

)