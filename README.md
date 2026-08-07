# Q2RTX upscaler write-up

A single self-contained HTML slide deck about running QuickSRNet Large on the Hexagon
NPU in Quake II RTX, built from Markdown by Mustache templates.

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

The talk is cut for **five minutes**: 7 slides including the title and colophon, so roughly
forty-five seconds each — the explorer on the results slide is meant to absorb more than that. Everything held back for questions is in the appendix behind the
colophon — that is where the detail went, not the bin, so keep it that way when editing.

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
