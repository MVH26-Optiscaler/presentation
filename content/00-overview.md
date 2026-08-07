---
id: overview
title: Overview
nav: Overview
lead: One 8-bit network, three ways of getting it in front of a frame — with progressively less of the renderer under our control.
---

| | Where it hooks in | What it shows |
|---|---|---|
| **Quake 2 RTX** *(desktop)* | Inside a path tracer whose source we own — Vulkan, our own upscaler pass | QuickSRNet 2x and 4x against the TAAU and FSR 1.0 that ship with it |
| **OptiScaler** *(Snapdragon X Elite)* | A shipped game, no source: swap the upscaler any DLSS/FSR/XeSS title already exposes | **23.48 ms** on the Adreno GPU → **18.20 ms** on the Hexagon NPU |
| **GameNative** *(Galaxy S25 Ultra)* | Windows games under wine, one layer lower: replace `libxess.dll` | Arm NSS in **2.3 ms**, on a GPU-bound frame with nothing else to give |

- **The same silicon story every time** — the network runs on a Hexagon NPU that is idle while you play, so reconstruction stops competing with the frame it reconstructs.
- **The interception point is an industry API, not a per-title mod.** Every title shipping XeSS, FSR or DLSS exposes the same surface.
- **Most of the work was not training.** It was graph surgery, quantization, and not stalling on the round trip.
