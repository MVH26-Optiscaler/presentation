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
| **Arm NSS** | The Witcher 3, on the frame path | **2.33 ms** on the Hexagon NPU |

**Zero changes to the game**, and the NPU work is nearly free: 2.33 ms of inference on an engine
that is otherwise idle, and **0.78 ms** on the render thread for the whole round trip. What it does
not yet buy is frame rate — at 1260x720 this title is GPU-bound at 93–96% and *not pixel-bound*:
native FSR 2 renders a quarter of the pixels and gains nothing. The reconstruction is cheap; the
frame it was meant to cheapen had nothing to give.
