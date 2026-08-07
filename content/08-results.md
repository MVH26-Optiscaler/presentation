---
id: results
title: How it compares
nav: Results
lead: Nine shots per viewpoint, captured at matched render cost, all at display resolution so they diff directly against each other.
---

### How the frames were captured

A console script drives the whole sweep from one key. It freezes the world (`cl_paused`,
which skips the server's game frame entirely, so monsters, doors, projectiles and
particles all stop without a map reload and the viewpoint survives), disables dynamic
resolution, hides console text, and then walks nine configurations:

| | 2x tier — render = display / 2 | 4x tier — render = display / 4 |
|---|---|---|
| Temporal | `1_taau_50` | `5_taau_25` |
| Spatial | `2_fsr_50` | `6_fsr_25` |
| Neural | `3_ai_2x_taa` | `7_ai_4x_taa` |
| Neural, no TAA | `4_ai_2x_notaa` | `8_ai_4x_notaa` |

plus `0_native_100` as the reference. The pairs are matched by construction rather than
by hand: the neural upscaler picks its own extent (`display / scale`) and ignores
`viewsize`, so 2x *is* the viewsize-50 render cost and 4x *is* the viewsize-25 cost.

Between every configuration the capture waits **120 rendered frames** before taking the
shot. That number is not arbitrary. `flt_taa_history_weight` is 0.95, so the residual
of the pre-switch history after N frames is `0.95^N`, and `0.95^120 = 0.2%` — below one
8-bit code word (`1/255 = 0.39%`). At 60 frames the residual is 4.6%, which is visible,
and would mean every shot carried a ghost of the setting before it.

### The 2x tier

At 2x the three methods are close enough that you have to go looking for the
differences, which is itself the result: a photograph-trained network holds its own
against two purpose-built reconstruction filters.

::: compare scene=city2_4 crop=console left=2_fsr_50 right=3_ai_2x_taa
**Left:** FSR 1.0. **Right:** QuickSRNet 2x. Same render cost, shown at 1:1. The console
screens are the hard case in this frame — small, high-contrast, saturated UI elements
against a dark panel. FSR keeps a shade more definition in the tiny button rows along
the bottom; the model's output is smoother, with less of the stair-stepping FSR leaves
on the panel's diagonal edge. Call it a draw, and note that a draw is the interesting
outcome here.
:::

::: compare scene=base1_3 crop=sign left=1_taau_50 right=3_ai_2x_taa
**Left:** TAAU. **Right:** QuickSRNet 2x. The lettering is right at the resolution limit
of a 50% render. The model recovers slightly crisper letterforms and a cleaner edge
along the top of the sign panel; TAAU is a touch softer everywhere. Neither invents
anything that is not in the native frame, which matters more than the sharpness.
:::

### The 4x tier

Four times fewer pixels is where reconstruction stops being a subtle matter of taste.

::: compare scene=train_11 crop=corridor left=6_fsr_25 right=7_ai_4x_taa
**Left:** FSR 1.0 from a 25% render. **Right:** QuickSRNet 4x. This is the clearest win
in the set. FSR's hazard stripes are visibly blocky — the diagonal edges break into
staircases and the small red pickup lights smear into rectangles. The model keeps those
edges continuous. It pays for it with softness: the enemy silhouette has less internal
detail than FSR's, which is noisier but not therefore more correct.
:::

::: compare scene=space_7 crop=vents left=5_taau_25 right=7_ai_4x_taa
**Left:** TAAU from a 25% render. **Right:** QuickSRNet 4x. Dark, low-contrast, and
almost entirely high-frequency geometry — the least forgiving frame in the set, and
the one where the model loses. TAAU keeps more separation between the vent slats;
the model smooths several of them together and softens the left-hand column noticeably.
The compensation is that the dark metal around them is much cleaner.
:::

### Against the reference

::: compare scene=city2_4 crop=console left=0_native_100 right=7_ai_4x_taa
**Left:** native, no upscaling at all. **Right:** QuickSRNet 4x, from one sixteenth of
the pixels. This is the honest comparison and the gap is not subtle: the rows of small
UI buttons along the bottom of the screen survive as coloured smears rather than
elements, and the thin crosshair lines on the display are gone entirely. Reconstructing
16x is asking for detail that was never sampled.
:::

### What TAA is doing for it

The model is purely spatial — one frame in, one frame out, no history, no motion
vectors. So TAA is the only thing suppressing per-pixel temporal noise before the model
ever sees the frame. The `notaa` shots are what that dependency costs.

The renderer's TAA pass still runs with `flt_taa 0`, but passes the frame through
untouched, so the input is still a valid frame — just un-antialiased and un-denoised
temporally. Nothing else changes; the extent is pinned to the render extent regardless,
so the no-TAA shot lands on exactly the same pixels and needs no session rebuild.

::: compare scene=train_11 crop=lamp left=7_ai_4x_taa right=8_ai_4x_notaa
**Left:** QuickSRNet 4x with TAA. **Right:** the same model, the same viewpoint, TAA
off. This is the largest difference on the page, and none of it is the model changing.
The grille teeth around the lamp housing collapse into hard staircases, the tube's
edge breaks up, and the whole frame gains a blocky, quantised look. The model does not
denoise or anti-alias; it faithfully upscales whatever it is handed, artifacts included.
:::

::: compare scene=base1_3 crop=lamp left=3_ai_2x_taa right=4_ai_2x_notaa
The same experiment at 2x, where the input frame carries four times the samples. The
effect is the same in kind and much smaller in degree — which is the shape of the
problem: the dependency is on sample density, and the model's usefulness is greatest
exactly where it can least be relied on alone.
:::
