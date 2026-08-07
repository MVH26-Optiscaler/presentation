---
id: snapdragon
title: GameNative
nav: GameNative
lead: Galaxy S25 Ultra — Snapdragon 8 Elite, Adreno 830, Hexagon HTP V79. Windows games, under wine, reconstructed on the NPU.
---

The same hook as OptiScaler, one layer lower: **replace Intel's `libxess.dll`** and the game hands
over its whole G-buffer — colour, depth, motion vectors, jitter. It is the one interception point
that survives **ARM64EC** translation, where runtime code patching does not.

| Running today | | |
|---|---|---|
| **SGSR 1.0** | Half-Life 2, D3D9 → DXVK | 640x480 → 1280x720 |
| **SGSR 2.0** | The Witcher 3, D3D12 → vkd3d | ~1 ms both passes |
| **Arm NSS** | in the game's own process | **2.3 ms** on the Hexagon NPU |

**The Witcher 3: 14–25 fps, zero changes to the game** — and GPU-bound at 72–75% utilisation, which
is exactly why reconstruction belongs on the NPU.
