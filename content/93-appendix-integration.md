---
id: appendix-integration
title: The integration in full
nav: Integration in full
appendix: true
---

ONNX Runtime with Qualcomm's QNN execution provider, pointed at the HTP backend:

```c
const char *provider_keys[] = {
    "backend_path", "htp_performance_mode",
    "htp_graph_finalization_optimization_mode" };
const char *provider_values[] = { "QnnHtp.dll", "high_performance", "3" };
api->SessionOptionsAppendExecutionProvider(session_options, "QNN", ...);
```

Two models ship, selected by the menu cvar: `quicksrnetlarge-2x-rgba-w8a8.onnx` and the 4x variant.

### Pinning the shape

The models declare free H and W; the HTP wants a static graph. So the extent is baked in at session creation:

```c
api->AddFreeDimensionOverrideByName(session_options, "height", extent.height);
api->AddFreeDimensionOverrideByName(session_options, "width",  extent.width);
```

- The session is now specific to that extent
- Changing resolution costs a full rebuild — **seconds**, the QNN EP finalizes the HTP graph from scratch
- So dynamic resolution scaling is **refused**, not merely slow
- Rebuilds are rate-limited, so dragging a resolution slider doesn't queue a dozen of them

### Who picks the resolution

- Upscaler on → it chooses the render extent itself: `display / scale`
- Output lands exactly on the display, final blit is a 1:1 copy
- The model's scale factor **is** the quality setting; `viewsize` does not apply
- Any other extent overshoots (wasted tensor) or undershoots (filtered back up)
- `flt_upscaler_render_scale` overrides with a percentage — at 100 it's supersampling, not upscaling. Far too slow to play, but the clean way to see what the model does to an artifact-free frame.

### Not waiting for it

- Round trip is pipelined **one frame deep**: frame N downloads into slot `N % 2`, frame N+1 runs inference on it
- The CPU waits on a fence the *previous* submit already signalled — no queue drain
- Transfer images are host-visible `LINEAR` Vulkan images the NPU and GPU both see as the same bytes → **usually no copy at all**
- Falls back to staging buffers when row pitch ≠ `width * 4`, which is why render width is aligned to 16

### Confirming it's real

- `upscaler_npu_test` — hammers inference so NPU utilization shows in Task Manager
- `upscaler_dump` — writes pre- and post-inference tensors of the next frame as PNGs
- `flt_upscaler_verbose` — raises ORT logging to per-node EP assignment

That last one is the authoritative answer to "is this actually on the NPU" — worth checking,
because a graph that silently partitions back to the CPU still produces correct pixels.
