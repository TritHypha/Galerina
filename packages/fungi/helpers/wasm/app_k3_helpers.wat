(module
  (memory 2 2048)
  (export "memory" (memory 0))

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

  ;; pure flow: isValidK3
  (func $isValidK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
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
  (export "isValidK3" (func $isValidK3))

  ;; pure flow: notK3
  (func $notK3 (param $p0 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p0)) (i32.const 0))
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
  (export "notK3" (func $notK3))

  ;; pure flow: andK3
  (func $andK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isValidK3 (local.get $p1)) (i32.const 0))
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
  (export "andK3" (func $andK3))

  ;; pure flow: orK3
  (func $orK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isValidK3 (local.get $p1)) (i32.const 0))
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
  (export "orK3" (func $orK3))

  ;; pure flow: impliesK3
  (func $impliesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isValidK3 (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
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
  (export "impliesK3" (func $impliesK3))

  ;; pure flow: all2K3
  (func $all2K3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $andK3 (local.get $p0) (local.get $p1))
  )
  (export "all2K3" (func $all2K3))

  ;; pure flow: all3K3
  (func $all3K3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $andK3 (call $andK3 (local.get $p0) (local.get $p1)) (local.get $p2))
  )
  (export "all3K3" (func $all3K3))

  ;; pure flow: any2K3
  (func $any2K3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $orK3 (local.get $p0) (local.get $p1))
  )
  (export "any2K3" (func $any2K3))

  ;; pure flow: any3K3
  (func $any3K3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $orK3 (call $orK3 (local.get $p0) (local.get $p1)) (local.get $p2))
  )
  (export "any3K3" (func $any3K3))

  ;; pure flow: boolToK3
  (func $boolToK3 (param $p0 i32) (result i32)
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
  (export "boolToK3" (func $boolToK3))

  ;; pure flow: requireAllowK3
  (func $requireAllowK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "requireAllowK3" (func $requireAllowK3))

  ;; pure flow: coalesceUnknownK3
  (func $coalesceUnknownK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (call $isValidK3 (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isValidK3 (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.get $p1)
  )
  (export "coalesceUnknownK3" (func $coalesceUnknownK3))

)