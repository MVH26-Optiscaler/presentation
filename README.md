# Enabling ML upscaling to improve video game runtime performance and image quality on Snapdragon devices

Render fewer pixels, reconstruct the rest with a quantized neural network — and run that
network on the one engine that is otherwise idle while you play. A 0.47 MB int8
super-resolution model, dispatched to the Hexagon NPU once per frame, in a path tracer
whose source we own, in shipped games we do not, and on a phone running them under wine.

**Three engines, three jobs.** The point of the work is the separation: reconstruction
moves off the engine that is already the bottleneck.

| Engine | What it does | Cost |
|---|---|---|
| **Adreno GPU** | Draws the frame at a reduced render extent (`display / scale`), then a 1:1 blit of the network's output. Nothing else — both pack and unpack compute shaders were deleted. | **Zero GPU compute budget** for the upscale itself. The GPU-side baselines it replaces are FSR 1.0 (two compute passes) and FSR 3.1.5. |
| **Hexagon NPU** | The whole upscale: one inference per frame, whole frame, `[1, H, W, 4]` NHWC RGBA, int8 on the HTP at `high_performance`. | QuickSRNet 2x, and **2.33 ms** for Arm NSS on a Galaxy S25 Ultra — off the critical path entirely, because it is a separate unit. |
| **CPU (Oryon)** | Orchestration only: the ONNX Runtime session, the one-frame-deep pipelining, and — on Windows-on-ARM — a native-ARM64 sidecar process, because a pure-ARM64 QNN DLL cannot load into an emulated x64 game. | The CPU waits on a fence the *previous* submit already signalled, so the queue never drains. |

**Measured, Firmament at 960x600 → 1920x1200 on a Snapdragon X Elite:** FSR 3.1.5 on the
Adreno GPU is **23.48 ms / 42.6 fps**; QuickSRNet 2x on the NPU is **18.20 ms / 55.0 fps**.
The upscale is no longer competing with the frame it upscales.

## The submission

The work the deck describes is spread across
[**MVH26-Optiscaler**](https://github.com/MVH26-Optiscaler). Both game forks have their
work on a `presentation` branch, which is what those links open.

| Repository | What it is |
|---|---|
| [Q2RTX](https://github.com/MVH26-Optiscaler/Q2RTX/tree/presentation) | Fork of NVIDIA's Quake II RTX. The NPU upscaler itself: ONNX Runtime on the QNN HTP backend, pipelined one frame deep behind the renderer, selected by a menu cvar. |
| [OptiScaler](https://github.com/MVH26-Optiscaler/OptiScaler/tree/presentation) | Fork of OptiScaler with an ONNX Runtime backend, so the same 8-bit graph replaces the upscaler in any game that ships DLSS, FSR or XeSS. `ort-server` / `ort-client` are the native-ARM64 sidecar and its transport — a pure-ARM64 QNN DLL cannot load into an emulated x64 game. |
| [quicksrnetlarge-traning](https://github.com/MVH26-Optiscaler/quicksrnetlarge-traning) | Training, quantization and export for QuickSRNet Large — DIV2K, int8 per-channel post-training, and the graph surgery that widens it to RGBA and frees H and W. |
| [xess-shim](https://github.com/MVH26-Optiscaler/xess-shim) | The Snapdragon interception point one layer lower: a drop-in `libxess.dll` that takes the game's G-buffer under wine and hands it to an upscaler of our choosing. |
| [nss-npu](https://github.com/MVH26-Optiscaler/nss-npu) | Arm NSS rebuilt from PyTorch weights to ONNX and put on the Hexagon HTP of a Galaxy S25 Ultra — 2.3 ms per frame, validated at 0.9994 correlation against Arm's reference tensors. |
| [GameNative](https://github.com/MVH26-Optiscaler/GameNative) | Where it goes next: the Windows game library running natively-fast on Snapdragon, with NPU reconstruction in the compositor rather than bolted onto each title. |
| [presentation](https://github.com/MVH26-Optiscaler/presentation) | This repository — the deck below. |

---

The rest of this README is about *this* repository: a single self-contained HTML slide
deck, built from Markdown by Mustache templates.

## Build

```
pip install --user pipenv          # once, if you don't have it
python -m pipenv install           # once
python -m pipenv run build         # -> build/index.html + build/assets/
python -m pipenv run serve         # build, then http://127.0.0.1:8000/
```

`build.py --clean` throws `build/` away first. Images are cached by source mtime, so
editing prose rebuilds in well under a second.

The output is `build/index.html` with all CSS and JS inlined — it makes no network
request — plus a sibling `build/assets/` of WebP derivatives. Both are gitignored;
`q2_images/` (Git LFS) is the source of truth.

## Editing

**Prose** lives in `content/*.md`, one file per section, ordered by filename. Each has
YAML front matter:

```markdown
---
id: results          # anchor, and the label on each of the section's slides
title: How it compares
nav: Results         # outline heading; set `nav: false` to keep it out of the outline
lead: One sentence under the heading, shown on the section's first slide.
appendix: true       # optional: reference material, kept out of the running count
---
```

An `appendix: true` section is emitted after the closing slide and numbered `A1`, `A2`,
… so the number on screen is how far through the *talk* you are rather than how many
slides exist behind it. The outline separates them under a rule.

**Slides** are cut out of the prose rather than marked up separately, so reorganising a
section reorganises the deck:

| In the Markdown | Gives you |
|---|---|
| `### A subheading` | a new slide, titled with that subheading |
| a `::: compare` / `::: figure` directive | a slide of its own, keeping the subheading above it |
| a line of `---` | a forced break, for a slide that is simply too full |

A slide that still overflows is scaled down to fit rather than clipped or scrolled, so
an overlong one costs legibility instead of content. `build.py` prints the slide count;
if a section is producing far more slides than you expected, a stray `---` is usually
why.

**Figures** are directives inside the Markdown. The body is the caption and is itself
Markdown:

```
::: compare scene=city2_4 crop=console left=2_fsr_50 right=3_ai_2x_taa
**Left:** FSR 1.0. **Right:** QuickSRNet 2x.
:::

::: figure scene=train_11 variant=0_native_100
A single frame, no comparison.
:::
```

| Attribute | Default | Meaning |
|---|---|---|
| `scene` | required | key under `scenes:` in `content/presentation.yaml` |
| `left` / `right` | required for `compare` | variant keys (the `0_native_100`-style filenames) |
| `variant` | required for `figure` | ditto |
| `crop` | none | a crop name under that scene; omit for the whole frame |
| `loupe` | `true` | hover magnifier, with a Lens on/off button |
| `zoom` | `3` on a crop, `1` on a full frame | source pixels per lens pixel |
| `pixelated` | `true` on a crop | nearest-neighbour scaling, so you see real pixels |
| `split` | `50` | where the divider starts, in percent |

**Scenes, crops and encode settings** live in `content/presentation.yaml`. Only variants
a directive actually references get encoded, so adding a scene is cheap. Crop rectangles
are `[x, y, w, h]` in native pixels of the 2560x1494 captures; an out-of-bounds rectangle
fails the build with a message naming the scene and crop.

All twelve capture sessions are in `q2_images/`; four are wired up. Swap any of them in
by pointing a scene's `dir:` at a different directory.

**Look and feel** is `static/style.css` and `static/app.js`, inlined verbatim at build
time, and `templates/*.mustache` for the page structure.

## Presenting it

The talk is cut for **five minutes**: 8 slides including the title and colophon. The two
comparison slides carry it — the explorer and the OptiScaler A/B are meant to absorb far more
than an even split, and the premise, the model and the integration are narrated over them
rather than given slides of their own. All three are in the appendix behind the colophon —
that is where the detail went, not the bin, so keep it that way when editing.

| Key | |
|---|---|
| `→` `↓` `space` `PageDn` | next slide |
| `←` `↑` `PageUp` | previous slide |
| `Home` / `End` | first / last slide |
| `O` | outline overlay; `Esc` closes it |
| `F` | fullscreen |
| `M` | magnifier on/off |

Swiping works on a touchscreen, except across a comparison, where a horizontal drag is
the divider instead. Every slide has its own URL (`#s12`), so a link opens the deck on
that slide; links written against the older scrolling build (`#results`) land on the
first slide of that section. Printing gives one slide per page.

Without JavaScript the deck degrades to the document it was written as: every slide
stacked and scrollable, comparisons shown side by side.

## Reading a comparison

Drag the divider on any comparison, or click either corner label to snap it fully to
that side. Focus the divider and use arrow keys (Shift for bigger steps), Home/End, or
`1`/`2`. Hovering magnifies, and the magnifier carries the divider with it, so you are
always magnifying the comparison rather than one side of it. The magnifier needs a mouse
or trackpad; on a touchscreen the divider still drags.

The **Lens** button in a figure's top corner turns the magnifier off when it gets in the
way of reading the frame whole -- `M` does the same from anywhere. It is one setting for
the whole page, remembered between visits, so it is off everywhere or on everywhere.
