---
id: training
title: Training
nav: Training
lead: Fine-tuned on DIV2K, on an AMD desktop GPU under ROCm. No CUDA anywhere in this project.
---

The model was fine-tuned on **DIV2K** — the standard super-resolution photograph set —
not on Quake II frames. That is worth stating plainly, because it sets the honest
baseline for everything below: the network has never seen a path-traced frame, an ASVGF
denoiser output, or a TAA history buffer. Every comparison further down is a
photograph-trained model being asked to upscale something that is not a photograph.

The recipe is unremarkable, on purpose:

| | |
|---|---|
| Loss | L1 |
| Optimizer | Adam, weight decay 0 |
| Learning rate | 1e-4, cosine annealed over the run |
| Epochs | 50 |
| Batch size | 16 |
| Split | 95 / 5 train / validation, deterministic seed |
| Augmentation | random horizontal flip, vertical flip, `rot90`, applied to both images of a pair |

Validation reports the YUV-weighted PSNR that the AI Hub model cards use, so the numbers
are comparable with published results rather than being a private metric.

### The training rig

Everything ran locally on a **Radeon RX 7800 XT** (`gfx1101`) under **ROCm 7.0**, with
`torch 2.10.0+rocm7.0`. The machine also has a Ryzen iGPU (`gfx1036`) that cannot run
these kernels, so the training scripts pin `HIP_VISIBLE_DEVICES=0` rather than letting
PyTorch pick.

There is a mildly annoying detail worth repeating to anyone doing the same thing: the
ROCm torch build depends on `triton-rocm`, which is published only on the PyTorch index
and never on PyPI, so a dependency resolver that reaches PyPI will fail — and if you
forget to pin `torch` on every install command, the resolver will happily satisfy
`torch>=2.4` with the **CUDA** build from PyPI and leave you wondering why nothing sees
the GPU.

So: trained on AMD, deployed on a Qualcomm NPU, with an Nvidia-authored renderer in
between. None of the three vendors' proprietary stacks are involved in the inference
path.
