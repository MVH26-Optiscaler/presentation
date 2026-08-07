---
id: snapdragon-reach
title: One hook, any game
nav: Why it generalises
lead: Nothing in this is specific to The Witcher 3, and nothing in it is specific to one phone.
---

We did not modify The Witcher 3 or Half-Life 2. We replaced an upscaler library the game already
loads. **Every title shipping XeSS, FSR or DLSS exposes the same surface** — colour, depth, motion
vectors, jitter — which is exactly the input a neural upscaler needs. That is not a coincidence:
those runtimes need it for the same reason.

**Any game.** The interception point is an industry API, not a per-title mod. The work carries to the
next game without new reverse engineering.

**Any Snapdragon.** Adreno for the shaders, Hexagon for the network — silicon that ships in every
flagship and sits idle while you play.

**Any frame budget.** Render at half resolution and reconstruct. The GPU keeps the milliseconds it
would have spent upscaling itself.

## Where this goes

A Linux distribution for Snapdragon that runs the Windows game library at native speed — Proton and
vkd3d tuned for Adreno, with NPU upscaling and frame reconstruction built into the compositor rather
than bolted onto each title. The hard parts here were translation-layer and driver problems, not
game problems, which is what makes an OS the right place to solve them once.

## What we would want to see before believing it scales

**Two games is not a survey.** Both titles here happen to ship an upscaler we can impersonate. A
title with none has no hook, and we have not measured how common that is across a library.

**NSS is not in the frame yet.** Everything reported about it — 2.33 ms, the quantization results,
the layout win — is inference measured in the game's process, not a frame the model produced.

**The one number that would settle it is missing.** No fps comparison exists between the shader path
and the NPU path in the same scene, because the NPU path does not yet produce a frame.
