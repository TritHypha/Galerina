(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: k3LifeDomainOk
  (func $k3LifeDomainOk (param $p0 i32) (result i32)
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
  (export "k3LifeDomainOk" (func $k3LifeDomainOk))

  ;; pure flow: k3LifeEvidenceOk
  (func $k3LifeEvidenceOk (param $p0 i32) (result i32)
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
  (export "k3LifeEvidenceOk" (func $k3LifeEvidenceOk))

  ;; pure flow: k3LifeFlagOk
  (func $k3LifeFlagOk (param $p0 i32) (result i32)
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
  (export "k3LifeFlagOk" (func $k3LifeFlagOk))

  ;; pure flow: k3LifeIdOk
  (func $k3LifeIdOk (param $p0 i32) (result i32)
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeIdOk" (func $k3LifeIdOk))

  ;; pure flow: k3LifeAnd
  (func $k3LifeAnd (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p1)) (i32.const 1))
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
  (export "k3LifeAnd" (func $k3LifeAnd))

  ;; pure flow: k3LifeOr
  (func $k3LifeOr (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p1)) (i32.const 1))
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
  (export "k3LifeOr" (func $k3LifeOr))

  ;; pure flow: k3LifeClass
  (func $k3LifeClass (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "k3LifeClass" (func $k3LifeClass))

  ;; pure flow: k3LifeGeneration
  (func $k3LifeGeneration (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeIdOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeIdOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeGeneration" (func $k3LifeGeneration))

  ;; pure flow: k3LifeStale
  (func $k3LifeStale (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeIdOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeIdOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeStale" (func $k3LifeStale))

  ;; pure flow: k3LifeStuck
  (func $k3LifeStuck (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeStuck" (func $k3LifeStuck))

  ;; pure flow: k3LifeLease
  (func $k3LifeLease (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeLease" (func $k3LifeLease))

  ;; pure flow: k3LifeExpiry
  (func $k3LifeExpiry (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeExpiry" (func $k3LifeExpiry))

  ;; pure flow: k3LifeCancel
  (func $k3LifeCancel (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeFlagOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeFlagOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeCancel" (func $k3LifeCancel))

  ;; pure flow: k3LifeRestart
  (func $k3LifeRestart (param $p0 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeRestart" (func $k3LifeRestart))

  ;; pure flow: k3LifeCustody
  (func $k3LifeCustody (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeCustody" (func $k3LifeCustody))

  ;; pure flow: k3LifeRetention
  (func $k3LifeRetention (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeRetention" (func $k3LifeRetention))

  ;; pure flow: k3LifeReset
  (func $k3LifeReset (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeReset" (func $k3LifeReset))

  ;; pure flow: k3LifeErase
  (func $k3LifeErase (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeErase" (func $k3LifeErase))

  ;; pure flow: k3LifeAlias
  (func $k3LifeAlias (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "k3LifeAlias" (func $k3LifeAlias))

  ;; pure flow: k3LifeAdmit
  (func $k3LifeAdmit (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (param $p10 i32) (param $p11 i32) (param $p12 i32) (param $p13 i32) (param $p14 i32) (result i32)
    (local $cancelV i32)
    (local $left i32)
    (local $mid i32)
    (local $right i32)
    (local $joined i32)
    (if (i32.ne (call $k3LifeDomainOk (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p1)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p3)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p4)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p5)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p6)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p7)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p8)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p9)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p10)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeDomainOk (local.get $p11)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p12) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p12) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p13) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p13) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $k3LifeEvidenceOk (local.get $p14)) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $cancelV (call $k3LifeCancel (local.get $p12) (local.get $p13)))
    (local.set $left (call $k3LifeAnd (call $k3LifeAnd (local.get $p0) (local.get $p1)) (call $k3LifeAnd (local.get $p2) (local.get $p3))))
    (local.set $mid (call $k3LifeAnd (call $k3LifeAnd (local.get $p4) (local.get $p5)) (call $k3LifeAnd (local.get $p6) (local.get $p7))))
    (local.set $right (call $k3LifeAnd (call $k3LifeAnd (local.get $p8) (local.get $p9)) (call $k3LifeAnd (local.get $p10) (local.get $p11))))
    (local.set $joined (call $k3LifeAnd (call $k3LifeAnd (local.get $left) (local.get $mid)) (call $k3LifeAnd (local.get $right) (local.get $cancelV))))
    (if (i32.eq (local.get $p14) (i32.const 0))
      (then
        (return (call $k3LifeAnd (i32.const 0) (local.get $joined)))
      )
    )
    (local.get $joined)
  )
  (export "k3LifeAdmit" (func $k3LifeAdmit))

)