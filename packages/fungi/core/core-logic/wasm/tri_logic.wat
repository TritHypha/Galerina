(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: isTriK3
  (func $isTriK3 (param $p0 i32) (result i32)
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
    (i32.const -1)
  )
  (export "isTriK3" (func $isTriK3))

  ;; pure flow: triNotK3
  (func $triNotK3 (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "triNotK3" (func $triNotK3))

  ;; pure flow: triAndK3
  (func $triAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isTriK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isTriK3 (local.get $p1)) (i32.const 1))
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
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "triAndK3" (func $triAndK3))

  ;; pure flow: triOrK3
  (func $triOrK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isTriK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isTriK3 (local.get $p1)) (i32.const 1))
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
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const -1)) (then (i32.eq (local.get $p1) (i32.const -1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "triOrK3" (func $triOrK3))

  ;; pure flow: triNorK3
  (func $triNorK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isTriK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isTriK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $triNotK3 (call $triOrK3 (local.get $p0) (local.get $p1)))
  )
  (export "triNorK3" (func $triNorK3))

  ;; pure flow: triXnorK3
  (func $triXnorK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isTriK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isTriK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const -1)) (then (i32.eq (local.get $p1) (i32.const -1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const -1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const -1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "triXnorK3" (func $triXnorK3))

  ;; pure flow: triImpliesK3
  (func $triImpliesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isTriK3 (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $isTriK3 (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (call $triOrK3 (call $triNotK3 (local.get $p0)) (local.get $p1))
  )
  (export "triImpliesK3" (func $triImpliesK3))

  ;; pure flow: triToBoolPolicyK3
  (func $triToBoolPolicyK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $isTriK3 (local.get $p0)) (i32.const 1))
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
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "triToBoolPolicyK3" (func $triToBoolPolicyK3))

  ;; pure flow: triToLogicStateIndex
  (func $triToLogicStateIndex (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const -1)
  )
  (export "triToLogicStateIndex" (func $triToLogicStateIndex))

  ;; pure flow: logicStateIndexToTri
  (func $logicStateIndexToTri (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -2)
  )
  (export "logicStateIndexToTri" (func $logicStateIndexToTri))

)