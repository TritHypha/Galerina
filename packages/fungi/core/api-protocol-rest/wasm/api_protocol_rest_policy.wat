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

  ;; pure flow: routeHealth
  (func $routeHealth (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 200))
      )
    )
    (i32.const 405)
  )
  (export "routeHealth" (func $routeHealth))

  ;; pure flow: routeOrders
  (func $routeOrders (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 200))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 201))
      )
    )
    (i32.const 405)
  )
  (export "routeOrders" (func $routeOrders))

  ;; pure flow: routeOrderItem
  (func $routeOrderItem (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 200))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 200))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 204))
      )
    )
    (i32.const 405)
  )
  (export "routeOrderItem" (func $routeOrderItem))

  ;; pure flow: dispatch
  (func $dispatch (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 400))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $routeHealth (local.get $p0)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 2))
      (then
        (return (call $routeOrders (local.get $p0)))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 3))
      (then
        (return (call $routeOrderItem (local.get $p0)))
      )
    )
    (i32.const 404)
  )
  (export "dispatch" (func $dispatch))

  ;; pure flow: main
  (func $main (result i32)
    (call $dispatch (i32.const 2) (i32.const 2))
  )
  (export "main" (func $main))

  ;; pure flow: restAdmissionK3
  (func $restAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (call $dispatch (local.get $p0) (local.get $p1)) (i32.const 400))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "restAdmissionK3" (func $restAdmissionK3))

)