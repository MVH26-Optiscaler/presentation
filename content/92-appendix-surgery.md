---
id: appendix-surgery
title: The graph in full
nav: Graph surgery in full
appendix: true
---

### What the alpha branch did

The exported model takes RGB and routes alpha around the network in a side branch of *unquantized*
uint8 ops:

```
image -> Slice[3:4] -> Tile -> DepthToSpace -> Concat -> upscaled_image
```

- No quantization encodings on those tensors → QNN HTP rejects `Tile`, `DepthToSpace` and `Concat` with `backendValidateOpConfig()` error **3110**
- By then ORT's layout transformer has rewritten `DepthToSpace` into its internal NHWC domain, which has no CPU kernel
- So there is no fallback — the session fails outright:

```
Node '/DepthToSpace_token_90' OpType:DepthToSpace with domain:
com.ms.internal.nhwc was inserted using the NHWC format as requested by
QNNExecutionProvider, but was not selected by that EP.
```

### What tiling cost

First working version ran the stock shape: `1x3x128x128` in, NCHW. A fixed shape means **tiling**,
and tiles run serially, one inference each. At 1080p:

| Render scale | Tiles per frame |
|---|---|
| viewsize 25 | 12 |
| viewsize 100 | 135 |
| viewsize 200 | 510 |

Every tile is its own dispatch with its own setup cost, and the count moves with resolution —
so the frame budget becomes a function of a setting rather than a constant.

### Getting to NHWC

Getting to NHWC is a wrap: `Transpose` nodes on the graph's I/O, which ORT's transpose optimizer
folds against the NHWC graph the QNN EP was building anyway. The output-side one vanishes.
The input-side one does not — the channel `Slice` blocks it — so it still runs on the CPU.

The loader refuses anything that is not `[1, H, W, 4]`, deliberately: an NCHW model would load,
run, and render colour bands.

### Working in sRGB

- Tone mapping leaves the TAA output **linear**
- Quantizing linear to 8 bits gives the model a transfer function it never trained on, and spends half the code words on highlights
- So round-trip images are `R8G8B8A8_SRGB` — hardware encodes in, decodes out
- Free, and it puts the model back in its training domain
