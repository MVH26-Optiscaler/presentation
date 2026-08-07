---
id: appendix-baselines
title: The baselines in full
nav: Baselines in full
appendix: true
---

### TAAU — temporal

- Reuses the existing TAA pass: jittered samples accumulate into a history buffer.
- Feed it a smaller render and it becomes an upsampler.
- Blend weight `flt_taa_history_weight` = 0.95, so old history decays as `0.95^N`.
- **Standing still:** excellent, converges near native.
- **Moving:** only motion vectors and a rejection heuristic — whatever it rejects falls back to one low-res frame.

### FSR 1.0 — spatial

- Two compute passes: EASU (edge-adaptive resample) → RCAS (sharpen).
- `src/refresh/vkpt/fsr.c` builds four pipelines, each in FP16/FP32 and SDR/HDR.
- Single-frame: no history, no motion vectors, nothing to reject.

Both hang off one cvar, so the three paths are mutually exclusive by construction:

```
flt_upscaling   0  none
                1  AMD FSR 1.0
                2  QuickSRNet Large 2x
                3  QuickSRNet Large 4x
```

### The two of them, 1:1

::: compare scene=space_7 crop=grating left=5_taau_25 right=6_fsr_25
Both existing options at 25% render cost, 1:1. **Left:** TAAU. **Right:** FSR 1.0.
FSR resolves more of the floor grating but amplifies detail that is only partly real — visibly noisier.
TAAU is cleaner and flatter. Neither is strictly better.
:::
