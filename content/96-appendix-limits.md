---
id: appendix-limits
title: Limits
nav: Limits
lead: What is still wrong with it, in rough order of how much it would be worth fixing.
appendix: true
---

- **The model is spatial only.** No history, no motion vectors. Everything temporal was put there by the TAA pass in front of it. A recurrent variant is the obvious next step — and a much harder quantization problem, because the state feeds back into itself.
- **A session is welded to one resolution.** Rebuilding the HTP graph takes seconds, so DRS isn't slow here, it's refused.
- **The input transpose still runs on the CPU.** ORT folds the output-side one away; the channel `Slice` blocks the input side. The fix belongs in the export pipeline.
- **There are no in-game numbers.** The PSNR table measures quantization loss on DIV2K, not Quake II quality. The renderer prints inference and stall times every 100 frames — the measurement exists, it just hasn't been written down.
