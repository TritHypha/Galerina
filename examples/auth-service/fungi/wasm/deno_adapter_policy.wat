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

  ;; pure flow: denoAdapterRouteK3
  (func $denoAdapterRouteK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 2))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "denoAdapterRouteK3" (func $denoAdapterRouteK3))

  ;; pure flow: denoAdapterStatusCode
  (func $denoAdapterStatusCode (param $p0 i32) (param $p1 i32) (result i32)
    (local $verdict i32)
    (local.set $verdict (call $denoAdapterRouteK3 (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $verdict) (i32.const 1))
      (then
        (return (i32.const 200))
      )
    )
    (if (i32.eq (local.get $verdict) (i32.const 0))
      (then
        (return (i32.const 503))
      )
    )
    (i32.const 404)
  )
  (export "denoAdapterStatusCode" (func $denoAdapterStatusCode))

  ;; pure flow: denoAdapterGovernanceK3
  (func $denoAdapterGovernanceK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (i32.const 1)
  )
  (export "denoAdapterGovernanceK3" (func $denoAdapterGovernanceK3))

)