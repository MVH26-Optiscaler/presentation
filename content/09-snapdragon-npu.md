---
id: snapdragon-npu
title: Four walls
nav: Four walls
lead: Getting Arm's NSS onto the Hexagon NPU from inside a Wine process. Each wall looked like the last one until it wasn't.
---

**The model does not ship as ONNX.** Arm publishes NSS as PyTorch weights and a compiled VGF. We
rebuilt it from their model gym and validated the export against Arm's own reference tensors before
it ever reached the device — **0.9994 correlation**. The subtlety is parameter order: the
`_param_constantN` names map by *execution* order, not declaration order, which puts the KPN
parameters ahead of `conv2d_9`. Get that wrong and the model still runs, still produces an image,
and is quietly wrong.

**Quantization is not a checkbox.** int8 per-channel is mandatory. Per-tensor quantization collapsed
one output head to **0.26** correlation while the other still read **0.996** — so a single healthy
metric proves nothing, and the failure is invisible unless you check every output.

**The NPU is not simply open.** An app cannot open the DSP node directly. Unsigned process domains
must be enabled explicitly. And Wine runs in a linker namespace where the vendor FastRPC libraries
are unreachable — they have to be staged under `/data` before the loader will find them. An Android
manifest `<uses-native-library>` entry does nothing here, because the Wine process is not in the
namespace that reads it.

**Failure is silent.** When QNN cannot reach the DSP, ONNX Runtime places every node on the CPU and
reports success. Three measurements — 45.7, 43.9, 43.4 ms — were recorded as NPU results while
running entirely on the CPU. The bridge now **refuses to start** rather than fall back, and the log
is checked for `All nodes placed on [QNNExecutionProvider]` before any number is believed.

## Layout was worth 2.6×

The HTP is NHWC-native. An NCHW interface made QNN insert layout conversions around every operator.
Wrapping the graph boundary in transposes took inference from **19.8 ms to 7.5 ms** with the graph
itself unchanged.

## Versions are load-bearing

ONNX Runtime ≥ 1.22 rejects the QNN interface version shipped in QAIRT 2.32 (2.24.0). The
`skip_qnn_version_check` option is a trap — it defers the failure into `CreateContext`, where it
presents as a crash rather than a version error. Pairing ORT **1.21.1** with that QAIRT is the fix.
