---
id: appendix-comparisons
title: How the frames were captured
nav: More comparisons
appendix: true
---

One console script drives the whole sweep: freeze the world (`cl_paused` — skips the server's game
frame, so monsters, doors and particles stop without a map reload), disable DRS, hide console text,
walk nine configurations.

| | 2x tier — render = display / 2 | 4x tier — render = display / 4 |
|---|---|---|
| Temporal | `1_taau_50` | `5_taau_25` |
| Spatial | `2_fsr_50` | `6_fsr_25` |
| Neural | `3_ai_2x_taa` | `7_ai_4x_taa` |
| Neural, no TAA | `4_ai_2x_notaa` | `8_ai_4x_notaa` |

plus `0_native_100` as reference.

- Pairs are matched **by construction**: the neural upscaler picks its own extent and ignores `viewsize`, so 2x *is* the viewsize-50 cost and 4x *is* the viewsize-25 cost
- **120 rendered frames** of settling between configs. Not arbitrary: `0.95^120 = 0.2%`, below one 8-bit code word (`1/255 = 0.39%`)
- At 60 frames the residual is 4.6% — visible. Every shot would carry a ghost of the previous setting

### What TAA is doing for it

- The model is **purely spatial** — one frame in, one frame out, no history, no motion vectors
- So TAA is the only thing suppressing temporal noise before the model sees anything
- With `flt_taa 0` the pass still runs but passes the frame through untouched — still a valid frame, just un-antialiased
- Extent is pinned regardless, so the no-TAA shot lands on identical pixels with no session rebuild
