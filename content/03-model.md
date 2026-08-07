---
id: model
title: The model
nav: The model
lead: QuickSRNet Large — small, boring, and quantizes well. All three matter more than peak quality.
---

QuickSRNet Large comes from Qualcomm's AI Hub model zoo. It is deliberately
unfashionable: a plain convolutional stack with no attention, no residual-in-residual
nesting, no normalisation layers.

- 64 feature channels, 11 intermediate 3x3 convolutions
- `Hardtanh(0, 1)` activations rather than ReLU or PReLU
- an anchor connection that adds a nearest-neighbour upscale of the input to the
  network's output, so the trunk only has to learn the residual
- a final `PixelShuffle` that turns `3 * s²` channels into an `s`-times larger image
- about 436 thousand parameters — 1.75 MB as float32, **0.47 MB** as int8

The design choices that look like limitations are the reasons it works here. `Hardtanh`
has a fixed, known output range, so activation quantization has nothing to estimate.
No normalisation layers means no per-tensor statistics that shift under quantization.
No attention means every op in the graph is one the Hexagon NPU already implements.

A larger network would produce better pixels. It would not produce them inside a frame
budget, and it would not survive being crushed to 8 bits.
