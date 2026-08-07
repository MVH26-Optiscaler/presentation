---
id: snapdragon-measured
title: Measured, not assumed
nav: Measured
lead: Where the milliseconds actually went, including the one measurement that contradicted what we thought we knew.
---

**The DSP idles unless asked otherwise.** One provider option is worth 3.2×:

| HTP performance mode | NSS inference |
|---|---|
| default — never set | 7.51 ms |
| balanced | 3.09 ms |
| high_performance | 2.41 ms |
| burst | 2.36 ms |
| sustained_high_performance | **2.33 ms** |

We ship `sustained_high_performance` rather than `burst`: burst profiles are time-limited by design
and would decay under a continuous frame loop. The difference between them is 0.03 ms — inside the
noise — so there is nothing to give up.

**The round trip costs more than the inference.** Moving the frame GPU → NPU → GPU measures about
**2.7 ms**: readback of 5.98 MB at best 0.82 ms, upload of 3.11 MB at best 0.09 ms, and the
synchronisation around them. A 2.33 ms model behind a 2.7 ms transfer is a transfer problem.

## The GPU is not running at the speed we assumed

Earlier profiling put native FSR 2 and our shim both at 72–75% GPU utilisation, and we concluded the
frame was GPU-bound — that the pixels the game rasterises were the limit. Measuring the clock as
well as the utilisation complicates that.

During gameplay the Adreno sits at **342–443 MHz while 76–84% busy**, on a part whose available
frequency table tops out at **1200 MHz**. `thermal_pwrlevel` is 0 throughout and the device is at
35 °C — so this is not heat, and it is not a hardware ceiling. The GPU is nearly saturated *at a
clock roughly a third of what it could be running*.

So "GPU-bound" is true in the narrow sense that the GPU is the busiest unit, and misleading in the
sense that mattered: the headroom is not gone, it is unclaimed. Whether a power-management policy is
holding the clock down — Samsung's Game Optimizing Service is the obvious suspect on this hardware —
is unresolved, and it is the single largest unexplored lever.

## Emulation

The Witcher 3 runs under **FEX**, not box64. GameNative selects the translator from the Wine version
string, so a container whose `emulator` field reads `Box64` still runs FEX when its Wine version is
`proton-10.0-arm64ec`. The `BOX64_*` environment variables are set on every launch and are inert
here. Worth knowing before tuning the wrong emulator, which we did.

## Still on the table

- **Pipeline the NPU one frame behind the GPU.** They are separate units, so 2.33 ms leaves the critical path entirely.
- **Zero-copy dmabuf tensors** remove the ~2.7 ms round trip.
- **A cached context binary** kills the ~1 s first-run graph compile.
