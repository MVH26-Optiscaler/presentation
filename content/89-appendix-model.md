---
id: model
title: The model
nav: The model
lead: QuickSRNet Large — small, boring, and quantizes well. All three matter more than peak quality.
appendix: true
---

From Qualcomm's AI Hub zoo: 64 channels, 11 intermediate 3x3 convolutions, a final `PixelShuffle`,
**~436 K parameters**. No attention, no normalisation, `Hardtanh(0, 1)` instead of ReLU — and the
limitations are the point, because a fixed activation range leaves quantization nothing to estimate
and every op is one the Hexagon NPU already implements.

**Trained** on DIV2K photographs — L1, Adam, 50 epochs, on a Radeon under ROCm.
**It has never seen a path-traced frame.**

**Quantized** to int8 afterwards, not during — 1.75 MB down to **0.47 MB**. **Per-channel weights
are worth 5.3 dB** over per-tensor; no other setting moved the number. The same flag decided Arm NSS
on the phone, where per-tensor collapsed one output head to 0.26 correlation while the other still
read 0.996 — **one healthy metric proves nothing.**

### Two edits, neither of them training

**Widened to RGBA.** The export routes alpha *around* the network in unquantized ops, which QNN HTP
rejects outright — error **3110**, no session at all. Fixed by widening the convolutions feeding
`DepthToSpace` to `4*s²` channels with zero weights on the new plane: constant alpha 255, colour
**bit-identical**.

**Given free H and W.** The stock export is `1x3x128x128`, and a fixed shape means tiling — 12 serial
dispatches a frame at quarter resolution, 510 at viewsize 200, so the frame budget moves with a
setting. **The shipped models take `[1, H, W, 4]`, NHWC RGBA: one inference, whole frame, any
resolution** — and that is byte-for-byte a packed `R8G8B8A8` image, so both pack and unpack compute
shaders were deleted.
