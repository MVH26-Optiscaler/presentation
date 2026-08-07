---
id: integration
title: Getting it on the NPU
nav: On the NPU
lead: A GPU to NPU to GPU round trip inside a frame is a hard pipeline stall. The integration is mostly about not waiting for it.
---

Inference goes through ONNX Runtime with Qualcomm's QNN execution provider, pointed at
the HTP backend:

```c
const char *provider_keys[] = {
    "backend_path", "htp_performance_mode",
    "htp_graph_finalization_optimization_mode" };
const char *provider_values[] = { "QnnHtp.dll", "high_performance", "3" };
api->SessionOptionsAppendExecutionProvider(session_options, "QNN", ...);
```

That dispatches to the Hexagon NPU on Windows-on-ARM64. Two models ship, selected by the
menu cvar: `quicksrnetlarge-2x-rgba-w8a8.onnx` and the 4x variant.

### Pinning the shape

The models declare free H and W, but the HTP wants a static graph, so the render extent
is baked into the session at creation:

```c
api->AddFreeDimensionOverrideByName(session_options, "height", extent.height);
api->AddFreeDimensionOverrideByName(session_options, "width",  extent.width);
```

The session is now specific to that extent. Changing resolution costs a full rebuild,
which takes **seconds** — the QNN EP finalizes the HTP graph from scratch. That has one
loud consequence: dynamic resolution scaling moves the extent every frame and cannot be
served at any useful rate, so the upscaler refuses to run alongside DRS rather than
stalling repeatedly. Rebuilds are also rate-limited, so a resolution slider being dragged
does not queue up a dozen of them.

### Who picks the resolution

While the upscaler is on it chooses the render extent itself: `display / scale`. The
model's output then lands exactly on the display and the final blit is a 1:1 copy. The
model's scale factor *is* the quality setting, and `viewsize` does not apply — any other
extent either overshoots the display, moving a tensor whose surplus the blit throws away,
or undershoots and gets filtered back up.

`flt_upscaler_render_scale` overrides that with a percentage. At 100 the path tracer runs
at native resolution and the model outputs `scale` times the display, which the blit then
downsamples — supersampling rather than upscaling. Far too slow to play, but it is the
clean way to see what the model does to a frame that has no reconstruction artifacts in
it to begin with.

### Not waiting for it

The round trip is pipelined a frame deep. Frame N downloads into slot `N % 2`; frame
N+1 runs inference on that slot and uploads the result. The CPU waits on a fence the
*previous* frame's submit already signalled, rather than draining the queue and standing
still.

On top of that, the transfer images are host-visible `LINEAR` Vulkan images that the NPU
and the GPU both see as the same bytes, so in the common case there is no copy in either
direction at all. It falls back to staging buffers when the driver's row pitch is not
exactly `width * 4`, which is why the render width is aligned to 16.

Two console commands exist for confirming any of this is real: `upscaler_npu_test`
hammers inference for a few seconds so NPU utilization shows up in Task Manager, and
`upscaler_dump` writes the pre- and post-inference tensors of the next frame out as PNGs.
`flt_upscaler_verbose` raises ONNX Runtime's logging to the level where per-node
execution-provider assignment is reported — which is the authoritative answer to "is this
actually on the NPU", and worth checking, because a graph that silently partitions back
to the CPU still produces correct pixels.
