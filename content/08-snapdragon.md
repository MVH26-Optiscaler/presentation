---
id: snapdragon
title: Windows games on Snapdragon
nav: Windows games
lead: The same idea, aimed at a harder target — a shipped Windows game, running under translation on a phone, with no source and no cooperation from the title.
---

Q2RTX is open source: the renderer could be modified to call an upscaler. A shipped game offers no
such surface. **The Witcher 3** and **Half-Life 2** run on a Galaxy S25 Ultra through
GameNative — Wine, Proton 10.0-arm64ec, DXVK and vkd3d-proton — with x86-64 code translated to
ARM64 as it executes.

**The hook is a DLL the game already loads.** We replace Intel's `libxess.dll` with our own. The
game calls XeSS the way it always has, and hands us exactly what a neural upscaler needs: colour,
depth, motion vectors and the jitter offset that produced them.

**That interception point was chosen because it survives translation.** Under ARM64EC, the usual
tricks do not. Runtime code patching, hot-patching a vtable, trampolining an export — these assume
the instruction stream you are rewriting is the one that runs, and here it is not. A DLL replacement
is resolved by the loader before any translation happens, so it works the way it would on x86.

## What runs today

**SGSR 1.0 — Half-Life 2.** D3D9 through DXVK, 640×480 upscaled to 1280×720, full screen.

**SGSR 2.0 — The Witcher 3.** D3D12 through vkd3d-proton. Arm ships the passes as GLSL; we ported
them to HLSL. Both passes together cost about **1 ms** of frame time.

**Arm NSS — on the Hexagon NPU, inside the game's own process.** 2.33 ms per inference, int8, the
whole graph as a single QNN node. It runs in the Wine process, alongside the game, reached through
a unixlib bridge.

**The frame you see is still produced by the shader path.** NSS is measured in-process and on the
NPU, but wiring its output into the render path is the step that is not finished. Nothing here
claims a neural-upscaled Witcher 3 frame.

## Numbers

| | |
|---|---|
| The Witcher 3, upscaled | **14–25 fps** |
| NSS inference on the NPU | **2.33 ms** |
| SGSR 2 GPU cost | **~1 ms** |
| Changes to the game | **none** |
