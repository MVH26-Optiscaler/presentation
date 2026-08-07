---
id: baselines
title: What Q2RTX already had
nav: The baselines
lead: Two upscalers, both hand-written, and both the thing to beat.
---

### TAAU — temporal upsampling

The path tracer already runs a temporal anti-aliasing pass with a jittered sample
position per frame. Feeding it a render smaller than the display turns it into an
upsampler: the history buffer accumulates sub-pixel samples over time, so a static
camera converges on something close to a native render. The blend weight is
`flt_taa_history_weight`, 0.95 by default — after N frames the pre-switch history has
decayed to `0.95^N`.

Its strength is also its weakness. Standing still it is excellent; moving, it has only
motion vectors and a rejection heuristic to decide what history is still valid, and
whatever it rejects falls back to a single low-resolution frame.

### FSR 1.0 — spatial upsampling

AMD's FidelityFX Super Resolution 1.0 is two compute passes: EASU, an edge-adaptive
directional resample, followed by RCAS, a sharpening filter. `src/refresh/vkpt/fsr.c`
builds four pipelines from them (EASU→RCAS, EASU→display, RCAS after EASU, RCAS after
TAAU), each compiled in FP16 and FP32 and in SDR and HDR variants. It is spatial and
single-frame: no history, no motion vectors, nothing to reject.

Both are exposed through one menu cvar, so the three paths are mutually exclusive by
construction:

```
flt_upscaling   0  none
                1  AMD FSR 1.0
                2  QuickSRNet Large 2x
                3  QuickSRNet Large 4x
```

::: compare scene=space_7 crop=grating left=5_taau_25 right=6_fsr_25
The two existing options at the same 25% render cost, at 1:1. **Left:** TAAU.
**Right:** FSR 1.0. FSR resolves considerably more of the floor grating — the mesh is
legible rather than implied — but it does so by amplifying high-frequency detail that
is only partly real, and the result is visibly noisier. TAAU is cleaner and flatter,
and the hazard stripes have smoother edges. Neither is strictly better, which is what
makes this a real comparison rather than a demo.
:::
