---
id: premise
title: The premise
nav: The premise
lead: Path tracing costs what it costs per pixel. The cheapest way to buy frames is to render fewer of them and reconstruct the rest.
---

Quake II RTX renders every frame by tracing rays. The cost scales with pixels, near
enough linearly, and unlike a rasteriser there is no cheap detail knob to turn — the
lighting *is* the expensive part. So the practical lever is resolution: render at half
or a quarter of the display, then reconstruct the missing pixels.

Q2RTX already shipped two ways of doing that, both hand-written filters. The question
this work asks is what a small neural network does instead, and whether it can be made
to run at all on hardware that is already in the machine but sitting idle — the NPU.

The answer is yes, at a cost: the model is 460 KB, runs entirely on the Hexagon NPU
once per frame, and never touches the GPU's compute budget. Getting there took more
graph surgery than training.

::: compare scene=base1_3 left=6_fsr_25 right=7_ai_4x_taa
Both frames were rendered at a quarter of the display's width and height, then
upscaled 4x to fill it. **Left:** AMD FSR 1.0. **Right:** QuickSRNet Large on the NPU.
Drag the handle; hover anywhere to magnify. The differences are small at this size,
which is the point — the rest of this page is mostly at 1:1.
:::
