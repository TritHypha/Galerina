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

  ;; pure flow: admitImportEntryCode
  (func $admitImportEntryCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "admitImportEntryCode" (func $admitImportEntryCode))

  ;; pure flow: admitImportEntryVerdictK3
  (func $admitImportEntryVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $code i32)
    (local.set $code (call $admitImportEntryCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "admitImportEntryVerdictK3" (func $admitImportEntryVerdictK3))

  ;; pure flow: seamVerifyBindingVerdictK3
  (func $seamVerifyBindingVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "seamVerifyBindingVerdictK3" (func $seamVerifyBindingVerdictK3))

  ;; pure flow: lowLevelAdmitVerdictK3
  (func $lowLevelAdmitVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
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
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "lowLevelAdmitVerdictK3" (func $lowLevelAdmitVerdictK3))

  ;; pure flow: wasmU32RangeVerdictK3
  (func $wasmU32RangeVerdictK3 (param $p0 i64) (result i32)
    (local $u16max i64)
    (local $u32max i64)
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
    (i32.const 1)
  )
  (export "wasmU32RangeVerdictK3" (func $wasmU32RangeVerdictK3))

  ;; pure flow: decLimitVerdictK3
  (func $decLimitVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 256))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "decLimitVerdictK3" (func $decLimitVerdictK3))

  ;; pure flow: decQuantizeCode
  (func $decQuantizeCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 7))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 5))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p3) (i32.const 0)) (then (i32.const 1)) (else (i32.lt_s (local.get $p4) (i32.const 0))))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p3) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "decQuantizeCode" (func $decQuantizeCode))

  ;; pure flow: decRescaleExactCode
  (func $decRescaleExactCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.lt_s (local.get $p3) (i32.const 0))))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 1)
  )
  (export "decRescaleExactCode" (func $decRescaleExactCode))

)