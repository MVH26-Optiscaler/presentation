---
id: limits
title: Limits
nav: Limits
lead: What is still wrong with it, in rough order of how much it would be worth fixing.
---

**The input transpose runs on the CPU.** Wrapping the graph's I/O in `Transpose` nodes
gets the declared layout to NHWC, and ONNX Runtime folds the output-side one away
against the NHWC graph the QNN EP builds. The input-side one survives, because the
channel `Slice` feeding the first convolutions blocks the fold. It is one uint8
transpose of a render-resolution frame, every frame, on the CPU. Removing it properly
belongs in the export pipeline rather than in a post-processing script.

**A session is welded to one resolution.** `AddFreeDimensionOverrideByName` pins the
extent, and rebuilding takes seconds because the QNN EP finalizes the HTP graph. Alt-tab
to a different resolution and the client freezes while it rebuilds. Dynamic resolution
scaling is not merely slow here, it is refused outright — there is no version of "rebuild
the graph every frame" that works.

**The model is spatial only.** It sees one frame and has no idea what the previous one
looked like, which is why the no-TAA comparisons above matter so much: everything
temporal in the output was put there by the pass in front of the model, not by the model.
A recurrent variant that carries its own state — and takes motion vectors and depth from
the engine — is the obvious next step, and is a significantly harder quantization problem
because the state feeds back into itself.

**It has never seen a path-traced frame.** The weights come from DIV2K photographs. The
frames it is asked to upscale are path-traced, denoised and temporally accumulated, with
noise and edge statistics that look nothing like a photograph. Everything above is a
domain-mismatched model performing about as well as it does — which is either an
encouraging result or an obvious thing to fix, depending on your mood.

**There are no in-game numbers.** The PSNR table measures quantization loss on the
validation split, not quality on Quake II frames, and no per-frame inference timings are
recorded here. The renderer prints them every 100 frames — inference milliseconds and
milliseconds blocked on the previous frame's GPU work — so the measurement exists; it
just has not been written down.
