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

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.mul (local.get $a) (local.get $b)))
    ;; no type is wider than i64 → detect overflow by dividing the product back; nested if guards a!=0.
    (if (i64.ne (local.get $a) (i64.const 0))
      (then (if (i64.ne (i64.div_s (local.get $r) (local.get $a)) (local.get $b)) (then unreachable))))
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

  ;; pure flow: definedK3
  (func $definedK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "definedK3" (func $definedK3))

  ;; pure flow: zeroLengthK3
  (func $zeroLengthK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i64.eq (local.get $p1) (i64.const 0))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (call $conditionVerdictK3 (local.get $p2))
  )
  (export "zeroLengthK3" (func $zeroLengthK3))

  ;; pure flow: powerOfTwo
  (func $powerOfTwo (param $p0 i32) (result i64)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i64.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i64.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i64.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i64.const 8))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i64.const 16))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i64.const 32))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i64.const 64))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i64.const 128))
      )
    )
    (i64.const 0)
  )
  (export "powerOfTwo" (func $powerOfTwo))

  ;; pure flow: governanceFlagBit
  (func $governanceFlagBit (param $p0 i64) (param $p1 i32) (result i32)
    (local $u16max i64)
    (local $u32max i64)
    (local $p i64)
    (local $shifted i64)
    (local $odd i64)
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $u16max (i64.const 65535))
    (local.set $u32max (call $fungi_checked_add_i64 (call $fungi_checked_mul_i64 (local.get $u16max) (i64.const 65536)) (local.get $u16max)))
    (if (i64.gt_s (local.get $p0) (local.get $u32max))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $p (call $powerOfTwo (local.get $p1)))
    (local.set $shifted (i64.div_s (local.get $p0) (local.get $p)))
    (local.set $odd (i64.rem_s (local.get $shifted) (i64.const 2)))
    (if (i64.eq (local.get $odd) (i64.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "governanceFlagBit" (func $governanceFlagBit))

)