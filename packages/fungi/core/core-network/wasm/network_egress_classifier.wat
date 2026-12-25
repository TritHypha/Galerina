(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: classifyIpv4Octets
  (func $classifyIpv4Octets (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 255))))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p1) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p1) (i32.const 255))))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p2) (i32.const 255))))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p3) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p3) (i32.const 255))))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 169)) (then (i32.eq (local.get $p1) (i32.const 254))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 169))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 254))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 8))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 127))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 172)) (then (i32.ge_s (local.get $p1) (i32.const 16))) (else (i32.const 0))) (then (i32.le_s (local.get $p1) (i32.const 31))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 192)) (then (i32.eq (local.get $p1) (i32.const 168))) (else (i32.const 0)))
      (then
        (return (i32.const 3))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 169)) (then (i32.eq (local.get $p1) (i32.const 254))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 100)) (then (i32.ge_s (local.get $p1) (i32.const 64))) (else (i32.const 0))) (then (i32.le_s (local.get $p1) (i32.const 127))) (else (i32.const 0)))
      (then
        (return (i32.const 6))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 192)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 198)) (then (i32.eq (local.get $p1) (i32.const 18))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 198)) (then (i32.eq (local.get $p1) (i32.const 19))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 192)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 2))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 198)) (then (i32.eq (local.get $p1) (i32.const 51))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 100))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 203)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 113))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 224)) (then (i32.le_s (local.get $p0) (i32.const 239))) (else (i32.const 0)))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 255)) (then (i32.eq (local.get $p1) (i32.const 255))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 255))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 255))) (else (i32.const 0)))
      (then
        (return (i32.const 10))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 240))
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 0)
  )
  (export "classifyIpv4Octets" (func $classifyIpv4Octets))

  ;; pure flow: isWord16
  (func $isWord16 (param $p0 i32) (result i32)
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 65535))))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isWord16" (func $isWord16))

  ;; pure flow: classifyIpv6Words
  (func $classifyIpv6Words (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $top64Zero i32)
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (call $isWord16 (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isWord16 (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isWord16 (local.get $p2)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isWord16 (local.get $p3)) (i32.const 1))))
      (then
        (return (i32.const 11))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (i32.ne (call $isWord16 (local.get $p4)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isWord16 (local.get $p5)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isWord16 (local.get $p6)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isWord16 (local.get $p7)) (i32.const 1))))
      (then
        (return (i32.const 11))
      )
    )
    (local.set $top64Zero (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 0))) (else (i32.const 0))))
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (local.get $top64Zero) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p5) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p6) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p7) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 8))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (local.get $top64Zero) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p5) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p6) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p7) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 64768)) (then (i32.eq (local.get $p1) (i32.const 3778))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p5) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p6) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p7) (i32.const 596))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (local.get $top64Zero) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0))) (then (if (result i32) (i32.eq (local.get $p5) (i32.const 65535)) (then (i32.const 1)) (else (i32.eq (local.get $p5) (i32.const 0))))) (else (i32.const 0))) (then (if (result i32) (i32.ne (local.get $p6) (i32.const 0)) (then (i32.const 1)) (else (i32.ne (local.get $p7) (i32.const 0))))) (else (i32.const 0)))
      (then
        (return (call $classifyIpv4Octets (i32.div_s (local.get $p6) (i32.const 256)) (i32.rem_s (local.get $p6) (i32.const 256)) (i32.div_s (local.get $p7) (i32.const 256)) (i32.rem_s (local.get $p7) (i32.const 256))))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (local.get $top64Zero) (then (i32.eq (local.get $p4) (i32.const 65535))) (else (i32.const 0))) (then (i32.eq (local.get $p5) (i32.const 0))) (else (i32.const 0))) (then (if (result i32) (i32.ne (local.get $p6) (i32.const 0)) (then (i32.const 1)) (else (i32.ne (local.get $p7) (i32.const 0))))) (else (i32.const 0)))
      (then
        (return (call $classifyIpv4Octets (i32.div_s (local.get $p6) (i32.const 256)) (i32.rem_s (local.get $p6) (i32.const 256)) (i32.div_s (local.get $p7) (i32.const 256)) (i32.rem_s (local.get $p7) (i32.const 256))))
      )
    )
    (if (if (result i32) (if (result i32) (if (result i32) (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 100)) (then (i32.eq (local.get $p1) (i32.const 65435))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p3) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p5) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (call $classifyIpv4Octets (i32.div_s (local.get $p6) (i32.const 256)) (i32.rem_s (local.get $p6) (i32.const 256)) (i32.div_s (local.get $p7) (i32.const 256)) (i32.rem_s (local.get $p7) (i32.const 256))))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8194))
      (then
        (return (call $classifyIpv4Octets (i32.div_s (local.get $p1) (i32.const 256)) (i32.rem_s (local.get $p1) (i32.const 256)) (i32.div_s (local.get $p2) (i32.const 256)) (i32.rem_s (local.get $p2) (i32.const 256))))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65152)) (then (i32.le_s (local.get $p0) (i32.const 65215))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 64512)) (then (i32.le_s (local.get $p0) (i32.const 65023))) (else (i32.const 0)))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 65280))
      (then
        (return (i32.const 7))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 8193)) (then (i32.eq (local.get $p1) (i32.const 3512))) (else (i32.const 0)))
      (then
        (return (i32.const 9))
      )
    )
    (if (local.get $top64Zero)
      (then
        (return (i32.const 9))
      )
    )
    (i32.const 0)
  )
  (export "classifyIpv6Words" (func $classifyIpv6Words))

  ;; pure flow: egressUrlGateDecision
  (func $egressUrlGateDecision (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p4)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p5)) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p6)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p7)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p8)) (i32.const 1))))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.ne (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p5) (i32.const 1)) (then (i32.ne (local.get $p6) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 4))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p7) (i32.const 1)) (then (i32.ne (local.get $p8) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 5))
      )
    )
    (i32.const 0)
  )
  (export "egressUrlGateDecision" (func $egressUrlGateDecision))

  ;; pure flow: resolvedAddressesGateK3
  (func $resolvedAddressesGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "resolvedAddressesGateK3" (func $resolvedAddressesGateK3))

)