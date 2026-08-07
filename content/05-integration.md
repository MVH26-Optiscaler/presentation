---
id: integration
title: Getting it on the NPU
nav: On the NPU
lead: A GPU → NPU → GPU round trip inside a frame is a hard pipeline stall. The integration is mostly about not waiting for it.
---

ONNX Runtime with Qualcomm's QNN execution provider on the HTP backend, `high_performance`,
graph finalization level 3. Two models ship, selected by the menu cvar: 2x and 4x.

**The shape is welded on at session creation.** The models declare free H and W; the HTP wants a
static graph, so `AddFreeDimensionOverrideByName` bakes the extent in. Changing resolution costs a
full graph rebuild — *seconds* — so dynamic resolution scaling is **refused, not merely slow**, and
rebuilds are rate-limited so dragging a slider can't queue a dozen of them.

**With the upscaler on, it picks the render extent itself:** `display / scale`, so output lands exactly
on the display and the final blit is a 1:1 copy. The model's scale factor *is* the quality setting.

**Not waiting for it:**

- Pipelined **one frame deep** — frame N downloads into slot `N % 2`, frame N+1 runs inference on it
- The CPU waits on a fence the *previous* submit already signalled, so the queue never drains
- Transfer images are host-visible `LINEAR` Vulkan images the NPU and GPU both read as the same bytes → **usually no copy at all**
