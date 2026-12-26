(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: mutationEvidence
  (func $mutationEvidence (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "mutationEvidence" (func $mutationEvidence))

  ;; pure flow: mutationExit
  (func $mutationExit (param $p0 i32) (result i32)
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
  (export "mutationExit" (func $mutationExit))

)