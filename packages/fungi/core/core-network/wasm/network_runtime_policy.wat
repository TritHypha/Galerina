(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_sub_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $b)) (i64.xor (local.get $a) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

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

  ;; pure flow: isTlsProtocolCode
  (func $isTlsProtocolCode (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isTlsProtocolCode" (func $isTlsProtocolCode))

  ;; pure flow: tlsPolicyVerdictK3
  (func $tlsPolicyVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p3)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p4)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p5)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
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
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i32.ne (local.get $p4) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i32.ne (local.get $p5) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "tlsPolicyVerdictK3" (func $tlsPolicyVerdictK3))

  ;; pure flow: endpointRuleVerdictK3
  (func $endpointRuleVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 7))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 6)) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "endpointRuleVerdictK3" (func $endpointRuleVerdictK3))

  ;; pure flow: destinationTlsVerdictK3
  (func $destinationTlsVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $isTlsProto i32)
    (if (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 7))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $isTlsProto (call $isTlsProtocolCode (local.get $p0)))
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.ne (local.get $isTlsProto) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.ne (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p2) (i32.const 1)) (then (i32.ne (local.get $isTlsProto) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "destinationTlsVerdictK3" (func $destinationTlsVerdictK3))

  ;; pure flow: httpMethodVerdictK3
  (func $httpMethodVerdictK3 (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "httpMethodVerdictK3" (func $httpMethodVerdictK3))

  ;; pure flow: httpResponseStatusVerdictK3
  (func $httpResponseStatusVerdictK3 (param $p0 i32) (result i32)
    (if (if (result i32) (i32.lt_s (local.get $p0) (i32.const 100)) (then (i32.const 1)) (else (i32.gt_s (local.get $p0) (i32.const 599))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "httpResponseStatusVerdictK3" (func $httpResponseStatusVerdictK3))

  ;; pure flow: rateLimitWindowDecisionI64
  (func $rateLimitWindowDecisionI64 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i32) (param $p5 i32) (result i32)
    (local $elapsed i64)
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.le_s (local.get $p3) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $elapsed (call $fungi_checked_sub_i64 (local.get $p1) (local.get $p2)))
    (if (i64.ge_s (local.get $elapsed) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 2)
  )
  (export "rateLimitWindowDecisionI64" (func $rateLimitWindowDecisionI64))

  ;; pure flow: webhookTimestampAgeDecisionI64
  (func $webhookTimestampAgeDecisionI64 (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i32)
    (local $age i64)
    (if (if (result i32) (i64.lt_s (local.get $p0) (i64.const 0)) (then (i32.const 1)) (else (i64.lt_s (local.get $p1) (i64.const 0))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i64.le_s (local.get $p2) (i64.const 0)) (then (i32.const 1)) (else (i64.gt_s (local.get $p2) (i64.const 600))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 2))
      )
    )
    (local.set $age (call $fungi_checked_sub_i64 (local.get $p1) (local.get $p0)))
    (if (i64.gt_s (local.get $age) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "webhookTimestampAgeDecisionI64" (func $webhookTimestampAgeDecisionI64))

  ;; pure flow: certNotExpiredVerdictI64
  (func $certNotExpiredVerdictI64 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i64) (result i32)
    (if (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i64.lt_s (local.get $p3) (local.get $p1)) (then (i32.const 1)) (else (i64.gt_s (local.get $p3) (local.get $p2))))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "certNotExpiredVerdictI64" (func $certNotExpiredVerdictI64))

  ;; pure flow: revocationFreshnessVerdictI64
  (func $revocationFreshnessVerdictI64 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    (local $age i64)
    (if (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p4) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p3) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $age (call $fungi_checked_sub_i64 (local.get $p3) (local.get $p2)))
    (if (i64.gt_s (local.get $age) (local.get $p4))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "revocationFreshnessVerdictI64" (func $revocationFreshnessVerdictI64))

  ;; pure flow: atomicStoreClaimVerdictK3
  (func $atomicStoreClaimVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (if (result i32) (if (result i32) (i32.ne (call $isBinaryFlag (local.get $p0)) (i32.const 1)) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p1)) (i32.const 1)))) (then (i32.const 1)) (else (i32.ne (call $isBinaryFlag (local.get $p2)) (i32.const 1))))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p3) (i32.const 2))
      (then
        (return (i32.const -1))
      )
      (else
    (if (i32.eq (local.get $p3) (i32.const 3))
      (then
        (return (i32.const -1))
      )
      (else
    (return (i32.const 0))
      )
    )
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "atomicStoreClaimVerdictK3" (func $atomicStoreClaimVerdictK3))

)