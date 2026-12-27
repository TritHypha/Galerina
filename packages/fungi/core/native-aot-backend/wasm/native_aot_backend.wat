(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; pure flow: nabExitK3
  (func $nabExitK3 (param $p0 i32) (result i32)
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
  (export "nabExitK3" (func $nabExitK3))

  ;; pure flow: nabAndWithZeroK3
  (func $nabAndWithZeroK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabAndWithZeroK3" (func $nabAndWithZeroK3))

  ;; pure flow: nabAndWithOneK3
  (func $nabAndWithOneK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabAndWithOneK3" (func $nabAndWithOneK3))

  ;; pure flow: nabAndK3
  (func $nabAndK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (call $nabAndWithZeroK3 (local.get $p1)))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $nabAndWithOneK3 (local.get $p1)))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabAndK3" (func $nabAndK3))

  ;; pure flow: nabEqOneK3
  (func $nabEqOneK3 (param $p0 i32) (result i32)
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
  (export "nabEqOneK3" (func $nabEqOneK3))

  ;; pure flow: nabZeroK3
  (func $nabZeroK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabZeroK3" (func $nabZeroK3))

  ;; pure flow: nabPresentK3
  (func $nabPresentK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabPresentK3" (func $nabPresentK3))

  ;; pure flow: nabNonNegK3
  (func $nabNonNegK3 (param $p0 i32) (result i32)
    (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0))
      (then (i32.const -1))
      (else (i32.const 1))
    )
  )
  (export "nabNonNegK3" (func $nabNonNegK3))

  ;; pure flow: nabAtLeastK3
  (func $nabAtLeastK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (result i32) (i32.lt_s (local.get $p0) (local.get $p1))
      (then (i32.const -1))
      (else (i32.const 1))
    )
  )
  (export "nabAtLeastK3" (func $nabAtLeastK3))

  ;; pure flow: nabFuelSufficientK3
  (func $nabFuelSufficientK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (result i32) (i32.gt_s (local.get $p0) (local.get $p1))
      (then (i32.const 0))
      (else (i32.const 1))
    )
  )
  (export "nabFuelSufficientK3" (func $nabFuelSufficientK3))

  ;; pure flow: nabVectorCountNonZeroK3
  (func $nabVectorCountNonZeroK3 (param $p0 i32) (result i32)
    (if (result i32) (i32.eq (local.get $p0) (i32.const 0))
      (then (i32.const 0))
      (else (i32.const 1))
    )
  )
  (export "nabVectorCountNonZeroK3" (func $nabVectorCountNonZeroK3))

  ;; pure flow: nabSubsetOpGateK3
  (func $nabSubsetOpGateK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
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
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 11))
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
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabSubsetOpGateK3" (func $nabSubsetOpGateK3))

  ;; pure flow: nabFuelChargeK3
  (func $nabFuelChargeK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $remOk i32)
    (local $costOk i32)
    (local $suffOk i32)
    (local $budgetOk i32)
    (local.set $remOk (call $nabNonNegK3 (local.get $p0)))
    (local.set $costOk (call $nabPositiveK3 (local.get $p1)))
    (local.set $suffOk (call $nabFuelSufficientK3 (local.get $p1) (local.get $p0)))
    (local.set $budgetOk (call $nabAndK3 (local.get $remOk) (local.get $costOk)))
    (call $nabAndK3 (local.get $budgetOk) (local.get $suffOk))
  )
  (export "nabFuelChargeK3" (func $nabFuelChargeK3))

  ;; pure flow: nabOverflowGateK3
  (func $nabOverflowGateK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabOverflowGateK3" (func $nabOverflowGateK3))

  ;; pure flow: nabTrampolineBoundaryK3
  (func $nabTrampolineBoundaryK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (result i32)
    (local $wxOk i32)
    (local $ptrOk i32)
    (local $unwindOk i32)
    (local $isoOk i32)
    (local $maxStackOk i32)
    (local $stackPosOk i32)
    (local $stackCapOk i32)
    (local $maxCodeOk i32)
    (local $codePosOk i32)
    (local $codeCapOk i32)
    (local $secA i32)
    (local $secB i32)
    (local $secOk i32)
    (local $stackA i32)
    (local $stackOk i32)
    (local $codeA i32)
    (local $codeOk i32)
    (local $boundsOk i32)
    (local.set $wxOk (call $nabEqOneK3 (local.get $p0)))
    (local.set $ptrOk (call $nabEqOneK3 (local.get $p1)))
    (local.set $unwindOk (call $nabEqOneK3 (local.get $p2)))
    (local.set $isoOk (call $nabEqOneK3 (local.get $p3)))
    (local.set $maxStackOk (call $nabPositiveK3 (local.get $p5)))
    (local.set $stackPosOk (call $nabPositiveK3 (local.get $p4)))
    (local.set $stackCapOk (call $nabAtMostK3 (local.get $p4) (local.get $p5)))
    (local.set $maxCodeOk (call $nabPositiveK3 (local.get $p7)))
    (local.set $codePosOk (call $nabPositiveK3 (local.get $p6)))
    (local.set $codeCapOk (call $nabAtMostK3 (local.get $p6) (local.get $p7)))
    (local.set $secA (call $nabAndK3 (local.get $wxOk) (local.get $ptrOk)))
    (local.set $secB (call $nabAndK3 (local.get $unwindOk) (local.get $isoOk)))
    (local.set $secOk (call $nabAndK3 (local.get $secA) (local.get $secB)))
    (local.set $stackA (call $nabAndK3 (local.get $maxStackOk) (local.get $stackPosOk)))
    (local.set $stackOk (call $nabAndK3 (local.get $stackA) (local.get $stackCapOk)))
    (local.set $codeA (call $nabAndK3 (local.get $maxCodeOk) (local.get $codePosOk)))
    (local.set $codeOk (call $nabAndK3 (local.get $codeA) (local.get $codeCapOk)))
    (local.set $boundsOk (call $nabAndK3 (local.get $stackOk) (local.get $codeOk)))
    (call $nabAndK3 (local.get $secOk) (local.get $boundsOk))
  )
  (export "nabTrampolineBoundaryK3" (func $nabTrampolineBoundaryK3))

  ;; pure flow: nabReproNativeBuildK3
  (func $nabReproNativeBuildK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (if (result i32) (i32.le_s (local.get $p2) (i32.const 0))
      (then (i32.const -1))
      (else (call $nabAndK3 (local.get $p0) (local.get $p1)))
    )
  )
  (export "nabReproNativeBuildK3" (func $nabReproNativeBuildK3))

  ;; pure flow: nabThreeWayParityK3
  (func $nabThreeWayParityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $vecNonNeg i32)
    (local $vecNonZero i32)
    (local $iwOk i32)
    (local $wnOk i32)
    (local $inOk i32)
    (local $k3Ok i32)
    (local $fuelOk i32)
    (local $vecOk i32)
    (local $misA i32)
    (local $misB i32)
    (local $misAB i32)
    (local $allMisOk i32)
    (local.set $vecNonNeg (call $nabNonNegK3 (local.get $p0)))
    (local.set $vecNonZero (call $nabVectorCountNonZeroK3 (local.get $p0)))
    (local.set $iwOk (call $nabZeroK3 (local.get $p1)))
    (local.set $wnOk (call $nabZeroK3 (local.get $p2)))
    (local.set $inOk (call $nabZeroK3 (local.get $p3)))
    (local.set $k3Ok (call $nabZeroK3 (local.get $p4)))
    (local.set $fuelOk (call $nabZeroK3 (local.get $p5)))
    (local.set $vecOk (call $nabAndK3 (local.get $vecNonNeg) (local.get $vecNonZero)))
    (local.set $misA (call $nabAndK3 (local.get $iwOk) (local.get $wnOk)))
    (local.set $misB (call $nabAndK3 (local.get $inOk) (local.get $k3Ok)))
    (local.set $misAB (call $nabAndK3 (local.get $misA) (local.get $misB)))
    (local.set $allMisOk (call $nabAndK3 (local.get $misAB) (local.get $fuelOk)))
    (call $nabAndK3 (local.get $vecOk) (local.get $allMisOk))
  )
  (export "nabThreeWayParityK3" (func $nabThreeWayParityK3))

  ;; pure flow: nabVerifiedUnitGateK3
  (func $nabVerifiedUnitGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $presOk i32)
    (local $backOk i32)
    (local $boundOk i32)
    (local $postOk i32)
    (local $a i32)
    (local $b i32)
    (local.set $presOk (call $nabPresentK3 (local.get $p0)))
    (local.set $backOk (call $nabEqOneK3 (local.get $p1)))
    (local.set $boundOk (call $nabEqOneK3 (local.get $p2)))
    (local.set $postOk (call $nabAndK3 (i32.const 1) (local.get $p3)))
    (local.set $a (call $nabAndK3 (local.get $presOk) (local.get $backOk)))
    (local.set $b (call $nabAndK3 (local.get $boundOk) (local.get $postOk)))
    (call $nabAndK3 (local.get $a) (local.get $b))
  )
  (export "nabVerifiedUnitGateK3" (func $nabVerifiedUnitGateK3))

  ;; pure flow: nabNativeSelfVerifyGateK3
  (func $nabNativeSelfVerifyGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    (local $envOk i32)
    (local $schOk i32)
    (local $bckOk i32)
    (local $girOk i32)
    (local $modOk i32)
    (local $rustOk i32)
    (local $postOk i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $ab i32)
    (local $cp i32)
    (local.set $envOk (call $nabPresentK3 (local.get $p0)))
    (local.set $schOk (call $nabEqOneK3 (local.get $p1)))
    (local.set $bckOk (call $nabEqOneK3 (local.get $p2)))
    (local.set $girOk (call $nabEqOneK3 (local.get $p3)))
    (local.set $modOk (call $nabEqOneK3 (local.get $p4)))
    (local.set $rustOk (call $nabEqOneK3 (local.get $p5)))
    (local.set $postOk (call $nabAndK3 (i32.const 1) (local.get $p6)))
    (local.set $a (call $nabAndK3 (local.get $envOk) (local.get $schOk)))
    (local.set $b (call $nabAndK3 (local.get $bckOk) (local.get $girOk)))
    (local.set $c (call $nabAndK3 (local.get $modOk) (local.get $rustOk)))
    (local.set $ab (call $nabAndK3 (local.get $a) (local.get $b)))
    (local.set $cp (call $nabAndK3 (local.get $c) (local.get $postOk)))
    (call $nabAndK3 (local.get $ab) (local.get $cp))
  )
  (export "nabNativeSelfVerifyGateK3" (func $nabNativeSelfVerifyGateK3))

  ;; pure flow: nabSecretTaintActiveK3
  (func $nabSecretTaintActiveK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $branchOk i32)
    (local $leakOk i32)
    (local $ctOk i32)
    (local.set $branchOk (call $nabZeroK3 (local.get $p1)))
    (local.set $leakOk (call $nabZeroK3 (local.get $p2)))
    (local.set $ctOk (call $nabAndK3 (local.get $branchOk) (local.get $leakOk)))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $ctOk))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabSecretTaintActiveK3" (func $nabSecretTaintActiveK3))

  ;; pure flow: nabSecretTaintGateK3
  (func $nabSecretTaintGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $evOk i32)
    (local $actOk i32)
    (local.set $evOk (call $nabPresentK3 (local.get $p1)))
    (local.set $actOk (call $nabSecretTaintActiveK3 (local.get $p0) (local.get $p2) (local.get $p3)))
    (call $nabAndK3 (local.get $evOk) (local.get $actOk))
  )
  (export "nabSecretTaintGateK3" (func $nabSecretTaintGateK3))

  ;; pure flow: nabSecretScrubActiveK3
  (func $nabSecretScrubActiveK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $slotOk i32)
    (local $reqOk i32)
    (local $scrubOk i32)
    (local $rbOk i32)
    (local $a i32)
    (local $b i32)
    (local.set $slotOk (call $nabPositiveK3 (local.get $p0)))
    (local.set $reqOk (call $nabAtLeastK3 (local.get $p2) (i32.const 3)))
    (local.set $scrubOk (call $nabAtLeastK3 (local.get $p1) (local.get $p2)))
    (local.set $rbOk (call $nabAndK3 (i32.const 1) (local.get $p3)))
    (local.set $a (call $nabAndK3 (local.get $slotOk) (local.get $reqOk)))
    (local.set $b (call $nabAndK3 (local.get $scrubOk) (local.get $rbOk)))
    (call $nabAndK3 (local.get $a) (local.get $b))
  )
  (export "nabSecretScrubActiveK3" (func $nabSecretScrubActiveK3))

  ;; pure flow: nabSecretScrubGateK3
  (func $nabSecretScrubGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $actOk i32)
    (local.set $actOk (call $nabSecretScrubActiveK3 (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (local.get $actOk))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabSecretScrubGateK3" (func $nabSecretScrubGateK3))

  ;; pure flow: nabSlice89AdmissionK3
  (func $nabSlice89AdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $ab i32)
    (local.set $a (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $nabAndK3 (local.get $p2) (local.get $p3)))
    (local.set $ab (call $nabAndK3 (local.get $a) (local.get $b)))
    (call $nabAndK3 (local.get $ab) (local.get $p4))
  )
  (export "nabSlice89AdmissionK3" (func $nabSlice89AdmissionK3))

  ;; pure flow: nabSlice90AdmissionK3
  (func $nabSlice90AdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local.set $a (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $nabAndK3 (local.get $p2) (local.get $p3)))
    (call $nabAndK3 (local.get $a) (local.get $b))
  )
  (export "nabSlice90AdmissionK3" (func $nabSlice90AdmissionK3))

  ;; pure flow: nabCfgGuardEnforcementGateK3
  (func $nabCfgGuardEnforcementGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $a i32)
    (local $b i32)
    (local $c i32)
    (local $ab i32)
    (local.set $a (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (local.set $b (call $nabAndK3 (local.get $p2) (local.get $p3)))
    (local.set $c (call $nabAndK3 (local.get $p4) (local.get $p5)))
    (local.set $ab (call $nabAndK3 (local.get $a) (local.get $b)))
    (call $nabAndK3 (local.get $ab) (local.get $c))
  )
  (export "nabCfgGuardEnforcementGateK3" (func $nabCfgGuardEnforcementGateK3))

  ;; pure flow: nabPositiveK3
  (func $nabPositiveK3 (param $p0 i32) (result i32)
    (if (result i32) (i32.gt_s (local.get $p0) (i32.const 0))
      (then (i32.const 1))
      (else (i32.const -1))
    )
  )
  (export "nabPositiveK3" (func $nabPositiveK3))

  ;; pure flow: nabGreaterK3
  (func $nabGreaterK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (result i32) (i32.gt_s (local.get $p0) (local.get $p1))
      (then (i32.const 1))
      (else (i32.const -1))
    )
  )
  (export "nabGreaterK3" (func $nabGreaterK3))

  ;; pure flow: nabAtMostK3
  (func $nabAtMostK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (result i32) (i32.le_s (local.get $p0) (local.get $p1))
      (then (i32.const 1))
      (else (i32.const -1))
    )
  )
  (export "nabAtMostK3" (func $nabAtMostK3))

  ;; pure flow: nabThermalThresholdValidK3
  (func $nabThermalThresholdValidK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $agePos i32)
    (local $ageCap i32)
    (local $pausePos i32)
    (local $pauseCap i32)
    (local $hardStopCap i32)
    (local $orderOk i32)
    (local $ageOk i32)
    (local $pauseOk i32)
    (local $stopOk i32)
    (local $ap i32)
    (local.set $agePos (call $nabPositiveK3 (local.get $p0)))
    (local.set $ageCap (call $nabAtMostK3 (local.get $p0) (i32.const 5000)))
    (local.set $pausePos (call $nabPositiveK3 (local.get $p1)))
    (local.set $pauseCap (call $nabAtMostK3 (local.get $p1) (i32.const 750)))
    (local.set $hardStopCap (call $nabAtMostK3 (local.get $p2) (i32.const 900)))
    (local.set $orderOk (call $nabGreaterK3 (local.get $p2) (local.get $p1)))
    (local.set $ageOk (call $nabAndK3 (local.get $agePos) (local.get $ageCap)))
    (local.set $pauseOk (call $nabAndK3 (local.get $pausePos) (local.get $pauseCap)))
    (local.set $stopOk (call $nabAndK3 (local.get $hardStopCap) (local.get $orderOk)))
    (local.set $ap (call $nabAndK3 (local.get $ageOk) (local.get $pauseOk)))
    (call $nabAndK3 (local.get $ap) (local.get $stopOk))
  )
  (export "nabThermalThresholdValidK3" (func $nabThermalThresholdValidK3))

  ;; pure flow: nabAuthenticatedThermalGateK3
  (func $nabAuthenticatedThermalGateK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $nabAndK3 (local.get $p0) (local.get $p1))
  )
  (export "nabAuthenticatedThermalGateK3" (func $nabAuthenticatedThermalGateK3))

  ;; pure flow: nabThermalStaleK3
  (func $nabThermalStaleK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (result i32) (i32.gt_s (local.get $p0) (local.get $p1))
      (then (i32.const 0))
      (else (i32.const 1))
    )
  )
  (export "nabThermalStaleK3" (func $nabThermalStaleK3))

  ;; pure flow: nabThermalAgeGateK3
  (func $nabThermalAgeGateK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $staleVerdict i32)
    (local.set $staleVerdict (call $nabThermalStaleK3 (local.get $p0) (local.get $p1)))
    (if (result i32) (i32.lt_s (local.get $p0) (i32.const 0))
      (then (i32.const -1))
      (else (local.get $staleVerdict))
    )
  )
  (export "nabThermalAgeGateK3" (func $nabThermalAgeGateK3))

  ;; pure flow: nabThermalPauseGateK3
  (func $nabThermalPauseGateK3 (param $p0 i32) (param $p1 i32) (result i32)
    (if (result i32) (i32.ge_s (local.get $p0) (local.get $p1))
      (then (i32.const 0))
      (else (i32.const 1))
    )
  )
  (export "nabThermalPauseGateK3" (func $nabThermalPauseGateK3))

  ;; pure flow: nabThermalHighGateK3
  (func $nabThermalHighGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $pauseVerdict i32)
    (local.set $pauseVerdict (call $nabThermalPauseGateK3 (local.get $p0) (local.get $p1)))
    (if (result i32) (i32.ge_s (local.get $p0) (local.get $p2))
      (then (i32.const -1))
      (else (local.get $pauseVerdict))
    )
  )
  (export "nabThermalHighGateK3" (func $nabThermalHighGateK3))

  ;; pure flow: nabThermalTempGateK3
  (func $nabThermalTempGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $nonLowVerdict i32)
    (local.set $nonLowVerdict (call $nabThermalHighGateK3 (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (result i32) (i32.lt_s (local.get $p0) (i32.const -400))
      (then (i32.const -1))
      (else (local.get $nonLowVerdict))
    )
  )
  (export "nabThermalTempGateK3" (func $nabThermalTempGateK3))

  ;; pure flow: nabPassiveThermalGateK3
  (func $nabPassiveThermalGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $threshOk i32)
    (local $ageOk i32)
    (local $tempOk i32)
    (local $readingOk i32)
    (local $sensorOk i32)
    (local.set $threshOk (call $nabThermalThresholdValidK3 (local.get $p2) (local.get $p4) (local.get $p5)))
    (local.set $ageOk (call $nabThermalAgeGateK3 (local.get $p1) (local.get $p2)))
    (local.set $tempOk (call $nabThermalTempGateK3 (local.get $p3) (local.get $p4) (local.get $p5)))
    (local.set $readingOk (call $nabAndK3 (local.get $p0) (local.get $threshOk)))
    (local.set $sensorOk (call $nabAndK3 (local.get $ageOk) (local.get $tempOk)))
    (call $nabAndK3 (local.get $readingOk) (local.get $sensorOk))
  )
  (export "nabPassiveThermalGateK3" (func $nabPassiveThermalGateK3))

  ;; pure flow: nabSlice94AdmissionK3
  (func $nabSlice94AdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    (local.set $a (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (call $nabAndK3 (local.get $a) (local.get $p2))
  )
  (export "nabSlice94AdmissionK3" (func $nabSlice94AdmissionK3))

  ;; pure flow: nabRuntimeThermalPollGateK3
  (func $nabRuntimeThermalPollGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $pollPos i32)
    (local $preMid i32)
    (local $allTherm i32)
    (local $safety i32)
    (local $pollsOk i32)
    (local.set $pollPos (call $nabPositiveK3 (local.get $p3)))
    (local.set $preMid (call $nabAndK3 (local.get $p0) (local.get $p1)))
    (local.set $allTherm (call $nabAndK3 (local.get $preMid) (local.get $p2)))
    (local.set $safety (call $nabAndK3 (local.get $p4) (local.get $p5)))
    (local.set $pollsOk (call $nabAndK3 (local.get $pollPos) (local.get $allTherm)))
    (call $nabAndK3 (local.get $pollsOk) (local.get $safety))
  )
  (export "nabRuntimeThermalPollGateK3" (func $nabRuntimeThermalPollGateK3))

  ;; pure flow: nabSlice96AdmissionK3
  (func $nabSlice96AdmissionK3 (param $p0 i32) (param $p1 i32) (result i32)
    (call $nabAndK3 (local.get $p0) (local.get $p1))
  )
  (export "nabSlice96AdmissionK3" (func $nabSlice96AdmissionK3))

  ;; pure flow: nabForcedKillNoAllowK3
  (func $nabForcedKillNoAllowK3 (param $p0 i32) (result i32)
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
      (else
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
      (else
    (return (i32.const -1))
      )
    )
      )
    )
    (unreachable) ;; #160: all match/while arms return — implicit [i32] tail
  )
  (export "nabForcedKillNoAllowK3" (func $nabForcedKillNoAllowK3))

  ;; pure flow: nabSlice97SupervisionGateK3
  (func $nabSlice97SupervisionGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $supErasure i32)
    (local $killGate i32)
    (local $s97 i32)
    (local.set $supErasure (call $nabAndK3 (local.get $p1) (local.get $p2)))
    (local.set $killGate (call $nabForcedKillNoAllowK3 (local.get $p3)))
    (local.set $s97 (call $nabAndK3 (local.get $supErasure) (local.get $killGate)))
    (call $nabAndK3 (local.get $p0) (local.get $s97))
  )
  (export "nabSlice97SupervisionGateK3" (func $nabSlice97SupervisionGateK3))

)