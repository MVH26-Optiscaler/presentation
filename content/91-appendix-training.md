---
id: appendix-training
title: The training recipe
nav: Training in full
appendix: true
---

**Trained on photographs, not Quake II frames.** The network has never seen a path-traced frame,
a denoiser output, or a TAA history buffer. Every comparison in the talk is a domain-mismatched model.

The recipe is unremarkable, on purpose:

| | |
|---|---|
| Loss | L1 |
| Optimizer | Adam, weight decay 0 |
| Learning rate | 1e-4, cosine annealed |
| Epochs | 50 |
| Batch size | 16 |
| Split | 95 / 5, deterministic seed |
| Augmentation | h-flip, v-flip, `rot90` — applied to both images of a pair |

Validation uses the YUV-weighted PSNR from the AI Hub model cards, so numbers stay comparable
with published results.

### The rig

- **Radeon RX 7800 XT** (`gfx1101`), **ROCm 7.0**, `torch 2.10.0+rocm7.0`
- Ryzen iGPU (`gfx1036`) can't run these kernels → scripts pin `HIP_VISIBLE_DEVICES=0`
- Gotcha: `triton-rocm` only exists on the PyTorch index, never PyPI — a resolver that reaches PyPI fails
- Worse gotcha: forget to pin `torch` and the resolver satisfies `torch>=2.4` with the **CUDA** build

Trained on AMD, deployed on a Qualcomm NPU, Nvidia-authored renderer in between.
None of the three vendors' proprietary stacks are in the inference path.

### Quantization, measured

Converted with ONNX Runtime `quantize_static`, QDQ format: **activations** uint8 asymmetric,
**weights** int8 symmetric per output channel, **calibration** MinMax over 256 real low-resolution
frames, opset 17, shape-inferred and pre-processed first. Post-training, not quantization-aware —
no fake-quant nodes in the loop. It simply survives well enough.

| Build | PSNR | Size |
|---|---|---|
| PyTorch, float32 | 41.30 dB | — |
| ONNX, float32 | 41.30 dB | 1.75 MB |
| ONNX, int8, **per-channel** weights | **39.93 dB** | 0.47 MB |
| ONNX, int8, per-tensor weights | 34.53 dB | 0.47 MB |

*Measured on the DIV2K validation split, not on Quake II frames — this is the cost of quantization,
not a claim about in-game quality.*

- Float export is **exact** — ONNX and PyTorch agree to two decimals, so any difference is quantization alone
- Per-channel is worth **5.3 dB** — an enormous margin for a boolean
- Calibration method (minmax / entropy / percentile) made **no measurable difference**
