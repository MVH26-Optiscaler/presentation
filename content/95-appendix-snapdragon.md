---
id: appendix-snapdragon
title: Four walls, getting NSS onto the NPU
nav: Snapdragon in full
appendix: true
---

**The model does not ship as ONNX.** Arm publishes NSS as PyTorch weights and a compiled VGF. It was
rebuilt from their model gym and the export validated against Arm's own reference tensors *before* it
ever reached the device — **0.9994 correlation**.

**Quantisation is not a checkbox.** int8 per-channel is mandatory. Per-tensor quietly collapsed one
output head to **0.26** correlation while the other still read 0.996 — **a single healthy metric
proves nothing.** The same flag was worth 5.3 dB on QuickSRNet; it is the one setting that decides
whether a small network survives 8 bits.

**The NPU is not simply open.** An app cannot open the DSP node directly, unsigned process domains
must be enabled explicitly, and wine runs in a linker namespace where the vendor FastRPC libraries
are unreachable until staged under `/data`.

**Failure is silent.** When QNN cannot reach the DSP, ONNX Runtime places every node on the CPU and
reports success. **Three measurements read as NPU results while running on the CPU.** The bridge now
refuses to start rather than fall back — the same reason Q2RTX exposes `flt_upscaler_verbose`.

### Where the milliseconds went

The DSP idles unless asked otherwise. One provider option is worth **3.2x**:

| `htp_performance_mode` | NSS inference |
|---|---|
| default — never set | 7.51 ms |
| `balanced` | 3.09 ms |
| `high_performance` | 2.41 ms |
| `burst` | 2.36 ms |
| **`sustained_high_performance`** | **2.33 ms** |

Sustained rather than burst, because burst profiles are time-limited by design and would decay under
a continuous frame loop.

**Layout was worth 2.6x on its own.** The HTP is NHWC-native, and an NCHW interface made QNN convert
layout around every operator: **19.8 ms → 7.5 ms with the graph itself unchanged** — the same lesson
that deleted Q2RTX's pack and unpack compute shaders.

### Why this generalises

- **Every title shipping XeSS, FSR or DLSS exposes the same surface** — an industry API, not a per-title mod. The work carries to the next game for free.
- Adreno for the shaders, Hexagon for the network: **silicon in every flagship, idle while you play.**
- **Where this goes:** a Linux distribution for Snapdragon running the Windows game library natively-fast, with NPU reconstruction in the compositor rather than bolted onto each title.

### Still on the table

- **Pipeline the NPU one frame behind the GPU.** They are separate units, so the 2.3 ms leaves the critical path entirely — which is what Q2RTX already does.
- **Zero-copy dmabuf tensors** remove the ~2.7 ms round trip.
- **A cached context binary** kills the ~1 s first-run compile.
