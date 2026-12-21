(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: k3wDomainOk
  (func $k3wDomainOk (param $p0 i32) (result i32)
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "k3wDomainOk" (func $k3wDomainOk))

  ;; pure flow: k3wEvidenceOk
  (func $k3wEvidenceOk (param $p0 i32) (result i32)
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "k3wEvidenceOk" (func $k3wEvidenceOk))

  ;; pure flow: k3wNot
  (func $k3wNot (param $p0 i32) (result i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "k3wNot" (func $k3wNot))

  ;; pure flow: k3wAnd
  (func $k3wAnd (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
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
    (i32.const 1)
  )
  (export "k3wAnd" (func $k3wAnd))

  ;; pure flow: k3wOr
  (func $k3wOr (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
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
    (i32.const -1)
  )
  (export "k3wOr" (func $k3wOr))

  ;; pure flow: k3wImplies
  (func $k3wImplies (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3wOr (call $k3wNot (local.get $p0)) (local.get $p1))
  )
  (export "k3wImplies" (func $k3wImplies))

  ;; pure flow: k3wXnor
  (func $k3wXnor (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3wAnd (call $k3wImplies (local.get $p0) (local.get $p1)) (call $k3wImplies (local.get $p1) (local.get $p0)))
  )
  (export "k3wXnor" (func $k3wXnor))

  ;; pure flow: k3wXor
  (func $k3wXor (param $p0 i32) (param $p1 i32) (result i32)
    (local $either i32)
    (local $both i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $either (call $k3wOr (local.get $p0) (local.get $p1)))
    (local.set $both (call $k3wAnd (local.get $p0) (local.get $p1)))
    (call $k3wAnd (local.get $either) (call $k3wNot (local.get $both)))
  )
  (export "k3wXor" (func $k3wXor))

  ;; pure flow: k3wExactlyOne2
  (func $k3wExactlyOne2 (param $p0 i32) (param $p1 i32) (result i32)
    (local $either i32)
    (local $both i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $either (call $k3wOr (local.get $p0) (local.get $p1)))
    (local.set $both (call $k3wAnd (local.get $p0) (local.get $p1)))
    (call $k3wAnd (local.get $either) (call $k3wNot (local.get $both)))
  )
  (export "k3wExactlyOne2" (func $k3wExactlyOne2))

  ;; pure flow: k3wExactlyOne3
  (func $k3wExactlyOne3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const -1))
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
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p2) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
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
        (return (i32.const 1))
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
    (i32.const -1)
  )
  (export "k3wExactlyOne3" (func $k3wExactlyOne3))

  ;; pure flow: k3wImpliesGated
  (func $k3wImpliesGated (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $lattice i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $lattice (call $k3wImplies (local.get $p0) (local.get $p1)))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (call $k3wAnd (i32.const 0) (local.get $lattice)))
      )
    )
    (if (i32.eq (local.get $lattice) (i32.const -1))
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
    (local.get $lattice)
  )
  (export "k3wImpliesGated" (func $k3wImpliesGated))

  ;; pure flow: k3wNegMin
  (func $k3wNegMin (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 127))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const -128))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -128))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 32767))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const -32768))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const -32768))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (if (i32.eq (local.get $p1) (i32.const -2147483648))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "k3wNegMin" (func $k3wNegMin))

  ;; pure flow: k3wNegMin64
  (func $k3wNegMin64 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3wEvidenceOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -2147483648))
      (then
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
      )
    )
    (i32.const 1)
  )
  (export "k3wNegMin64" (func $k3wNegMin64))

  ;; pure flow: k3wStore
  (func $k3wStore (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3wEvidenceOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 127))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const -128))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 16))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 32767))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.lt_s (local.get $p1) (i32.const -32768))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "k3wStore" (func $k3wStore))

  ;; pure flow: k3wReadVerdict
  (func $k3wReadVerdict (param $p0 i32) (result i32)
    (if (i32.gt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p0)
  )
  (export "k3wReadVerdict" (func $k3wReadVerdict))

  ;; pure flow: k3wReadInt
  (func $k3wReadInt (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "k3wReadInt" (func $k3wReadInt))

  ;; pure flow: k3wNarrow
  (func $k3wNarrow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.ne (call $k3wEvidenceOk (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (if (i32.lt_s (local.get $p0) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
      )
    )
    (if (i32.eq (local.get $p3) (i32.const -1))
      (then
        (if (i32.ge_s (local.get $p0) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $k3wStore (local.get $p2) (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (if (i32.ge_s (local.get $p1) (i32.const 0))
          (then
            (return (i32.const -1))
          )
        )
        (return (call $k3wStore (local.get $p2) (local.get $p1) (i32.const 1)))
      )
    )
    (i32.const -1)
  )
  (export "k3wNarrow" (func $k3wNarrow))

  ;; pure flow: k3wNumber
  (func $k3wNumber (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (call $k3wEvidenceOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $k3wStore (local.get $p2) (local.get $p1) (i32.const 1))
  )
  (export "k3wNumber" (func $k3wNumber))

  ;; pure flow: k3wAdmit
  (func $k3wAdmit (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $left i32)
    (local $right i32)
    (local $joined i32)
    (if (i32.ne (call $k3wDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wDomainOk (local.get $p5)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3wEvidenceOk (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $left (call $k3wAnd (call $k3wAnd (local.get $p0) (local.get $p1)) (local.get $p2)))
    (local.set $right (call $k3wAnd (call $k3wAnd (local.get $p3) (local.get $p4)) (local.get $p5)))
    (local.set $joined (call $k3wAnd (local.get $left) (local.get $right)))
    (if (i32.eq (local.get $p6) (i32.const 0))
      (then
        (return (call $k3wAnd (i32.const 0) (local.get $joined)))
      )
    )
    (local.get $joined)
  )
  (export "k3wAdmit" (func $k3wAdmit))

)