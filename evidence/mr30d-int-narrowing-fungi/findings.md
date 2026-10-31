# MEM-R30d: the Int64-to-Int32 narrowing rule in .fungi

Date: 2026-10-31. Branch `grok/mem-r30d-fungi-narrowing-20261031` off Galerina main 118094a8d.

## What it is

`packages/fungi/memory/src/int-narrowing.fungi` (14 pure flows) is the .fungi version of the
MEM-R30b rule that `galerina.mjs` (TS/JS reference, frozen) applies at compile time. It works on width
ids, never on wide values, so no Int64 value is held anywhere in the .fungi source.

Width ids: 1 Int (alias of Int32), 2 Int32, 3 Int8, 4 Int16, 5 UInt8, 6 Byte, 7 UInt16, 8 UInt32,
9 Int64, 10 UInt64. Any other id is UNKNOWN.

* `classifyWidthPair(from, to)`: 0 not classified, 1 ALIAS (Int <-> Int32 only), 2 WIDENING (the
  target range contains the source range), 3 NARROWING (it does not). Containment is decided by sign
  and bit width: same sign needs `fromBits <= toBits`; unsigned into signed needs `fromBits < toBits`;
  signed into unsigned never fits. UInt64 <-> Int64 is narrowing both ways. Byte and UInt8 are distinct
  names with the same range (WIDENING, not ALIAS), as in the reference.
* `narrowVerdictWire`: K3 byte for the pair. ALLOW 0x01 (alias/widening), DENY 0xFF (narrowing,
  FUNGI-INT-NARROW-001, reason INT_NARROWING), UNKNOWN 0x80 for any unknown width. `narrowAdmits`
  admits only exact ALLOW, so UNKNOWN is refused like DENY. No wrap and no truncation path exists.
* `liftsToNarrowDeny` and `keepsAdvisory` mirror `integerNarrowingDiagnostics` (only error
  severity on the three shapes FUNGI-TYPE-002/005/008 becomes a DENY) and `withoutIntegerWidthHandled`
  (ALIAS and NARROWING are dropped from the generic list whatever their severity).

## Tests

`packages/fungi/memory/tests/mr30d-int-narrowing-fungi/`, run through the real compiler and
`galerina.mjs run --invoke`:

* differential file (8 tests, pass): width table matches `INVOKE_INTEGER_RANGES` and the header;
  full 14x10 classification matrix (including unknown ids 0, -1, 11, 99) and the gate row equal the
  reference `classifyIntegerWidthDiagnostic`; named K3 wire cases (Int64->Int DENY, UInt64<->Int64
  DENY, Int->Int64 ALLOW, Int->Int32 ALLOW, unknown 0x80); lift and advisory filter equal the reference
  over sources 2/5/8/3/0 and severities error/warning/info; code and reason strings; unknown ids never
  classified.
* mutant file: unmutated file passes the probe and 7/7 mutants are killed (same-sign strict, unsigned
  into signed at equal width, alias removed, UNKNOWN admitted, Int64 as 32 bits, severity ignored,
  off-shape source classified).

## Not changed

TS stays frozen. The compiler still enforces the rule through the JS reference; wiring the .fungi
flows into the compile path waits for Step Y/Z.