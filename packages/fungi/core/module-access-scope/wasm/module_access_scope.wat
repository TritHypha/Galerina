(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: maScopeK3
  (func $maScopeK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "maScopeK3" (func $maScopeK3))

  ;; pure flow: maUpgradeK3
  (func $maUpgradeK3 (param $p0 i32) (result i32)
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
    (i32.const -1)
  )
  (export "maUpgradeK3" (func $maUpgradeK3))

  ;; pure flow: maExitK3
  (func $maExitK3 (param $p0 i32) (result i32)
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
  (export "maExitK3" (func $maExitK3))

)