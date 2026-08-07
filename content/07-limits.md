---
id: limits
title: Limits
nav: Limits
lead: What is still wrong with it, in rough order of how much it would be worth fixing.
---

**The model is spatial only.** One frame in, one frame out, no history, no motion vectors. Everything
temporal in the output was put there by the TAA pass in front of it — turn TAA off and the frame
falls apart, and none of that is the model changing. A recurrent variant is the obvious next step,
and a much harder quantization problem because the state feeds back into itself.

**A session is welded to one resolution.** Rebuilding the HTP graph takes seconds, so DRS isn't slow
here, it's refused. There is no version of "rebuild the graph every frame" that works.

**The input transpose still runs on the CPU.** ORT folds the output-side `Transpose` away; the
input-side one survives because the channel `Slice` blocks the fold. One uint8 transpose of a
render-resolution frame, every frame. The fix belongs in the export pipeline.

**It has never seen a path-traced frame,** and **there are no in-game numbers** — the PSNR table
measures quantization loss on DIV2K, not Quake II quality. The renderer prints inference and stall
times every 100 frames, so the measurement exists. It just hasn't been written down.
