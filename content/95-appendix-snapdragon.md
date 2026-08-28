---
id: appendix-snapdragon
title: Four walls, getting NSS onto the NPU
nav: Snapdragon in full
appendix: true
---

**The model does not ship as ONNX.** Arm publishes NSS as PyTorch weights and a compiled VGF. It was
rebuilt from their model gym and the export validated against Arm's own reference tensors *before* it
ever reached the device — **0.9994 correlation**.

**Quantisation is not a checkbox.** int8 per-channel is mandatory. Per-tensor quietly collapsed one
output head to **0.26** correlation while the other still read 0.996 — **a single healthy metric
proves nothing.** The same flag was worth 5.3 dB on QuickSRNet.

**The NPU is not simply open.** An app cannot open the DSP node directly, unsigned process domains
must be enabled explicitly, and wine runs in a linker namespace where the vendor FastRPC libraries
are unreachable until staged under `/data`.

**Failure is silent.** When QNN cannot reach the DSP, ONNX Runtime places every node on the CPU and
reports success — **52 ms a frame against 1.5, with no error anywhere.** Three measurements read as
NPU results while running on the CPU. The bridge now refuses to start rather than fall back — the
same reason Q2RTX exposes `flt_upscaler_verbose`.

### 61 ms to 2.33 ms

Not one change to the network. Every row is a property of *this* silicon:

| Build | Mean | What changed |
|---|---|---|
| fp32 NCHW, `enable_htp_fp16_precision` | 61.14 ms | first working |
| int8 QDQ, per-channel | 23.78 ms | the HTP is an int8 engine |
| int8 **NHWC** interface | 7.51 ms | the HTP is NHWC-native |
| + sustained DSP clock | **2.33 ms** | one provider option |

**Layout was worth 2.6x**: an NCHW interface made QNN convert layout around every operator — the same
lesson that deleted Q2RTX's pack and unpack compute shaders. **The clock was worth 3.2x**: the DSP
idles at a conservative profile unless asked (`balanced` 3.09 ms, `high_performance` 2.41, `burst`
2.36, `sustained_high_performance` **2.33** — sustained, because burst profiles are time-limited by
design). Accuracy *improved* with int8, to **0.99997**, because Arm's reference is itself int8.

### The frame, against native

The Witcher 3 at 1260x720, same save, same spot:

| Configuration | Render | Mean FPS |
|---|---|---|
| vanilla, no upscaler | 1260x720 | 54.9 |
| native FSR 2, Performance | 630x360 | 55.2 |
| NSS, images borrowed, no work submitted | 630x360 | 50.3 |
| NSS, full path | 630x360 | ~32 |

**The game is not pixel-bound here.** FSR 2 renders a quarter of the pixels and gains nothing, so
there was never 4x of GPU work to reclaim and no upscaler could have looked good on this test. **Nor
is the interception expensive** — interop measures 0.01 ms, and borrowing the game's four images
while submitting nothing costs ~5 FPS.

What remains is our own Vulkan work, and that accounting does not close: per-pass timestamps total
**2.73 ms** against a frame-time difference of **8–16 ms**, most likely `ALL_COMMANDS` barriers
draining a tile-based GPU. **Witcher 3 is a poor benchmark for this** — our passes are a fixed cost in
output resolution while the saving scales with how expensive the game is, and this one is already at
the frame cap.

### Out of process, because of one thread

**Creating the QNN session inside the wine process kills the controller.** It dies the moment NSS
initialises — at the menu, before a single inference has run:

| Stage reached in bridge init | Pad |
|---|---|
| `dlopen libonnxruntime.so` | works |
| + vendor libs, FastRPC, unsigned PD | works |
| + ORT `CreateSession` with the QNN EP | **dead** |

What it kills is `wine_xinput_hid`, the thread wine's XInput stack polls HID on. Deferring init does
not rescue it: early the thread never starts, late it starts and is killed. **Ordering is not the
lever; the architecture is.** So the session lives in its own process and wine never loads QNN.

That cost a round trip, taken from **11.4 ms to 0.78 ms** — tensors out of the socket and into a
shared tmpfs mapping, pipelined a frame deep, and then the one that mattered: a `HOST_CACHED`
readback buffer. `HOST_VISIBLE|HOST_COHERENT` is write-combined on Adreno, so reading the 2.8 MB
tensor ran at about 400 MB/s. The in-process build paid the identical penalty inside ORT's own read.

### Still on the table

- **Zero-copy through dmabuf.** `AHardwareBuffer` is the currency — Vulkan imports and exports it, FastRPC maps dmabuf FDs onto the DSP. It removes the ~2.7 ms GPU transfer *and* the heap copy QNN's DMA requirement forces today.
- **int8 all the way to the shaders.** Arm's pre- and post-process already exchange int8, so the Quantize/Dequantize left at the session boundary — 6.3 M elements in, 3.3 M out, every frame — is pure waste.
- **Close the 8–16 ms.** Bisecting the barriers is worth more than any further NPU work: inference is already 2.33 ms of a ~30 ms frame.
- **The operator surface is the limit, not the compute.** Style transfer — six times NSS, so ~13 ms if it ran the way NSS does — gets 90–133 ms, and its int8 session fails outright: QNN rejects `InstanceNormalization` in NHWC, and the architecture has fifteen of them.
- **Where this goes:** every title shipping XeSS, FSR or DLSS exposes the same surface — an industry API, not a per-title mod — on silicon that ships in every flagship and sits idle while you play.
