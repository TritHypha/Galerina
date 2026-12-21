# Passive hardware observations

The hardware-sensor plugin runs a pinned read-only probe behind a single outstanding request. Call sensors(), await read() and close in a finally block. The host checks the sequence, reply size, physical ranges and elapsed time. Each observation expires. A caller must re-evaluate freshness at dispatch. The adapter never changes a device setting.

The pure gates in `packages/fungi/core/hardware-sensor-plugin/src/hardware_sensor.fungi` run alongside the separately compiled GPU governance and thermal taper modules. The test provider calls evaluate with fixed sensor arrays. Only verdict 1 is permission. A wire sentinel invalidates its input before composition. A valid refusal dominates missing evidence. A successful transport alone grants nothing.

This profile expects the 190 W board with 90 °C slowdown and a 105–115 W enforced limit. Only the idle bit is ignored. CPU policy uses a 95 W reference and 61 W ceiling. The read-only HWiNFO mapping supplies optional CPU measurements. Windows system time counters supply utilisation. Missing or stale thermal data withholds combined permission even when the GPU passes. No CSV or temperature substitute is used. Probe time includes driver calls and can reach tens of milliseconds on this machine.

Run the package test with Node's test runner on Windows with the specified device. It checks synthetic gates and live observations against a separate command-line read. The SHA-256 pins detect changes against the reviewed adapter. They cannot authenticate a compromised driver, Windows host or writable checkout.
