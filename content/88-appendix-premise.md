---
id: premise
title: The premise
nav: The premise
lead: Path tracing costs what it costs per pixel. The cheapest way to buy frames is to render fewer of them and reconstruct the rest.
appendix: true
---

There is no cheap detail knob: the lighting *is* the expensive part, so the only real lever is
resolution.

**Q2RTX already does this twice, by hand:**

- **TAAU**, temporal — the existing TAA pass fed a smaller render. Near native standing still; moving, whatever its rejection heuristic throws out falls back to one low-res frame.
- **FSR 1.0**, spatial — two compute passes, EASU then RCAS. No history, no motion vectors, nothing to reject.

Neither is strictly better than the other, which is what makes them a useful pair to measure
against. So: what does a small neural net do instead — and can it run on the NPU, hardware
already in the machine and sitting idle?

**Answer: yes.** 460 KB model, 8-bit, entirely on the Hexagon NPU, once per frame, zero GPU compute
budget. **Getting there took more graph surgery than training** — which is most of what follows.
