---
id: quantization
title: Quantization
nav: Quantization
lead: 8-bit weights and activations, applied after training. One flag is worth 5.3 dB.
---

The NPU wants integers. The float model is converted with ONNX Runtime's static
post-training quantization — `quantize_static`, QDQ format — with:

- **activations** as uint8, asymmetric
- **weights** as int8, symmetric, **per output channel**
- **MinMax** calibration over 256 real low-resolution frames
- opset 17, shape-inferred and pre-processed first

This is post-training quantization, not quantization-aware training: the network is
never fine-tuned with fake-quant nodes in the loop. It simply survives well enough not
to need it.

### What it costs

| Build | PSNR | Size |
|---|---|---|
| PyTorch, float32 | 41.30 dB | — |
| ONNX, float32 | 41.30 dB | 1.75 MB |
| ONNX, int8, **per-channel** weights | **39.93 dB** | 0.47 MB |
| ONNX, int8, per-tensor weights | 34.53 dB | 0.47 MB |

Measured on the fine-tune's own held-out validation split — DIV2K photographs, not
Quake II frames. Treat them as a statement about how much the *quantization* costs, not
about in-game quality; the comparisons further down are the in-game argument.

Two things fall out of that table. The float export is exact — ONNX float and PyTorch
agree to two decimal places, so any quality difference is quantization and nothing else.
And the per-channel flag is worth **5.3 dB**, an enormous margin for a boolean. The
activation calibration method — minmax, entropy, percentile — made no measurable
difference at all. If you are quantizing a small convolutional network and have one
thing to get right, it is per-channel weights.
