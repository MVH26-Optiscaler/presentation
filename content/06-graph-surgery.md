---
id: graph-surgery
title: Making it deployable
nav: Graph surgery
lead: The model as exported does not run on the NPU at all. Two changes fixed that, and neither of them is training.
---

The float model was correct and the quantized model was correct, and the Hexagon
backend refused to load either. Everything in this section is graph-level work on the
exported ONNX file — the weights are untouched throughout.

### RGB to RGBA

The renderer's frames are `R8G8B8A8`. The model as exported takes RGB and carries the
alpha channel around the network in a side branch of *unquantized* uint8 ops:

```
image -> Slice[3:4] -> Tile -> DepthToSpace -> Concat -> upscaled_image
```

Those tensors have no quantization encodings, so the QNN HTP backend rejects every op
in the branch with `backendValidateOpConfig()` error **3110** — the `Tile`, the
`DepthToSpace` and the `Concat`. By the time it fails, ONNX Runtime's layout transformer
has already rewritten the `DepthToSpace` into its internal NHWC domain, which has no CPU
kernel either, so the session does not fall back — it fails outright:

```
Node '/DepthToSpace_token_90' OpType:DepthToSpace with domain:
com.ms.internal.nhwc was inserted using the NHWC format as requested by
QNNExecutionProvider, but was not selected by that EP.
```

The fix folds alpha into the quantized network instead of routing around it. The two
convolutions feeding `DepthToSpace` grow from `3*s²` to `4*s²` output channels; the
added plane gets **zero weights** and a bias large enough to saturate the output `Clip`,
so `DepthToSpace` lands a constant 1.0 in channel 3 and the existing `Mul(255)` / `Round`
/ `Cast` turns it into alpha 255. Then the alpha side branch is deleted, and the first
convolutions are widened to take four input channels so the leading `Slice` disappears
too.

An all-zero filter contributes nothing, so **the colour channels come out bit-identical**
— the conversion script asserts exactly that. Alpha stops being the input's alpha
nearest-upscaled and becomes a constant, which is what the renderer wanted anyway.

### 128x128 tiles to a whole frame

The first working version ran the stock shape: `1 x 3 x 128 x 128` in, `1 x 3 x 512 x 512`
out, NCHW. A fixed input shape means the frame has to be **tiled**, and the tiles run
serially, one inference each. At 1080p that is:

| Render scale | Tiles per frame |
|---|---|
| viewsize 25 | 12 |
| viewsize 100 | 135 |
| viewsize 200 | 510 |

Every one of those is a separate dispatch with its own setup cost, and the tile count
moves with resolution, which makes the frame budget a function of a setting rather than
a constant.

The current models declare height and width as **free dimensions** and take NHWC RGBA —
`[1, H, W, 4]`. One inference, whole frame, any resolution. The layout change is what
makes it worth doing: `[1, H, W, 4]` uint8 is byte-for-byte a tightly packed
`R8G8B8A8` image, so the frame moves in and out with a plain `vkCmdCopyImageToBuffer`
and `vkCmdCopyBufferToImage` and **both pack and unpack compute shaders were deleted**.
The float→unorm8 conversion, the `[0,1]` clamp and the linear→sRGB encode all fall out
of the blit that feeds it.

Getting the declared layout to NHWC is itself a wrap: the graph's inputs and outputs get
a pair of `Transpose` nodes, which ONNX Runtime's transpose optimizer then folds away
against the NHWC graph the QNN EP was going to build anyway. The output-side one
disappears entirely. The input-side one does not — the channel `Slice` feeding the first
convolutions blocks it — so it runs on the CPU. That is one uint8 transpose of a
render-resolution frame per inference, and it is still there.

The loader refuses anything whose input is not `[1, H, W, 4]`, deliberately: an NCHW
model would load, run, and render colour bands instead of an image.

### Working in sRGB

Tone mapping leaves the TAA output **linear**. Quantizing that to 8 bits for the tensor
would hand the model a transfer function it was never trained on and spend half the code
words on highlights, so the round-trip images are `R8G8B8A8_SRGB` and the hardware does
the encode on the way in and the decode on the way out. Free, and it puts the model back
in the domain its training data lived in.
