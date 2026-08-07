#!/usr/bin/env python3
"""Build the upscaler write-up into a single scrollable HTML file.

    pipenv run build            build/index.html + build/assets/
    pipenv run serve            build, then serve build/ on localhost:8000

Content lives in content/*.md (Markdown + YAML front matter), the page shell in
templates/*.mustache, and everything the page needs at runtime in static/.  The
CSS and JS are inlined into the output, so build/index.html makes no network
request of any kind -- it only ever reads its sibling assets/ directory.

Figures are written as fenced directives inside the Markdown:

    ::: compare scene=base1_3 crop=grating left=2_fsr_50 right=3_ai_2x_taa
    Caption, itself Markdown.
    :::

Directives are pulled out *before* Markdown runs and their rendered HTML put
back afterwards, so Markdown never sees generated markup and cannot mangle it.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path

import chevron
import markdown
import yaml
from PIL import Image

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "content"
TEMPLATES = ROOT / "templates"
STATIC = ROOT / "static"
BUILD = ROOT / "build"
ASSETS = BUILD / "assets"
CACHE_FILE = BUILD / ".cache.json"

# Markdown would happily reflow, escape or wrap a raw HTML blob, so widgets are
# swapped for a token that survives it: no punctuation, no leading digit, and
# nothing that looks like a link or an emphasis marker.
TOKEN = "xwidgetplaceholderx{}x"
TOKEN_RE = re.compile(r"(?:<p>\s*)?" + TOKEN.format(r"(\d+)") + r"(?:\s*</p>)?")

DIRECTIVE_RE = re.compile(
    r"^:::[ \t]+(?P<name>[a-z][a-z0-9_-]*)(?P<attrs>[^\n]*)\n"
    r"(?P<body>.*?)"
    r"^:::[ \t]*$\n?",
    re.MULTILINE | re.DOTALL,
)
ATTR_RE = re.compile(r"(?P<key>[a-zA-Z_][\w-]*)=(?P<val>\"[^\"]*\"|'[^']*'|\S+)")
FRONT_MATTER_RE = re.compile(r"\A---[ \t]*\n(?P<yaml>.*?)\n---[ \t]*\n", re.DOTALL)


class BuildError(Exception):
    """A problem in the content or config, reported without a traceback."""


# --------------------------------------------------------------------------
# Stage 1 -- configuration
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class Scene:
    key: str
    directory: str
    title: str
    crops: dict[str, list[int]]


@dataclass(frozen=True)
class Variant:
    key: str
    label: str
    short: str


class Config:
    def __init__(self, data: dict, path: Path):
        self.path = path
        self.site = data.get("site", {})
        images = data.get("images", {})
        self.source_root = ROOT / images.get("source_root", "q2_images")
        self.view_width = int(images.get("view_width", 1600))
        self.view_quality = int(images.get("view_quality", 82))
        self.crop_quality = int(images.get("crop_quality", 92))
        self.hires_width = int(images.get("hires_width", 2560))
        self.hires_quality = int(images.get("hires_quality", 80))

        self.variants: dict[str, Variant] = {}
        for key, v in (data.get("variants") or {}).items():
            v = v or {}
            label = v.get("label", key)
            self.variants[key] = Variant(key, label, v.get("short", label))

        self.scenes: dict[str, Scene] = {}
        for key, s in (data.get("scenes") or {}).items():
            s = s or {}
            if "dir" not in s:
                raise BuildError(f"scene '{key}' in {path.name} has no 'dir'")
            crops = {}
            for cname, rect in (s.get("crops") or {}).items():
                if not (isinstance(rect, list) and len(rect) == 4):
                    raise BuildError(
                        f"scene '{key}' crop '{cname}': expected [x, y, w, h], got {rect!r}"
                    )
                crops[cname] = [int(n) for n in rect]
            self.scenes[key] = Scene(key, s["dir"], s.get("title", key), crops)

    def scene(self, key: str, where: str) -> Scene:
        if key not in self.scenes:
            known = ", ".join(sorted(self.scenes)) or "(none)"
            raise BuildError(f"{where}: unknown scene '{key}'. Known scenes: {known}")
        return self.scenes[key]

    def variant(self, key: str, where: str) -> Variant:
        if key not in self.variants:
            known = ", ".join(sorted(self.variants)) or "(none)"
            raise BuildError(f"{where}: unknown variant '{key}'. Known variants: {known}")
        return self.variants[key]

    def source_png(self, scene: Scene, variant: str, where: str) -> Path:
        p = self.source_root / scene.directory / f"{variant}.png"
        if not p.is_file():
            raise BuildError(f"{where}: missing source image {p.relative_to(ROOT)}")
        return p


def load_config() -> Config:
    path = CONTENT / "presentation.yaml"
    if not path.is_file():
        raise BuildError(f"missing {path.relative_to(ROOT)}")
    return Config(yaml.safe_load(path.read_text(encoding="utf-8")) or {}, path)


# --------------------------------------------------------------------------
# Stage 2 -- image derivatives
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class ImageRequest:
    """One WebP to produce. `kind` decides how the source PNG is transformed.

    view   whole frame scaled to view_width -- what a full-frame figure shows
    hires  whole frame at hires_width -- only the loupe ever samples this
    crop   a native-resolution rectangle, never resampled, so a crop figure
           shows real pixels rather than a resize of them
    """

    scene: str
    variant: str
    kind: str
    crop: str | None = None

    @property
    def rel_path(self) -> str:
        stem = self.variant
        if self.kind == "crop":
            stem = f"{stem}--{self.crop}"
        elif self.kind == "hires":
            stem = f"{stem}@hi"
        return f"assets/{self.scene}/{stem}.webp"


class ImageBuilder:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.requests: dict[ImageRequest, str] = {}
        self.sizes: dict[str, tuple[int, int]] = {}
        try:
            self.cache = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.cache = {}
        self.new_cache: dict[str, dict] = {}
        self.encoded = 0
        self.reused = 0

    def request(self, req: ImageRequest, where: str) -> str:
        """Register a derivative and return the URL the page should use."""
        scene = self.cfg.scene(req.scene, where)
        self.cfg.variant(req.variant, where)
        self.cfg.source_png(scene, req.variant, where)
        if req.kind == "crop":
            if req.crop not in scene.crops:
                known = ", ".join(sorted(scene.crops)) or "(none)"
                raise BuildError(
                    f"{where}: scene '{scene.key}' has no crop '{req.crop}'. Defined: {known}"
                )
        self.requests[req] = req.rel_path
        return req.rel_path

    def _params(self, req: ImageRequest) -> dict:
        cfg = self.cfg
        if req.kind == "view":
            return {"kind": "view", "w": cfg.view_width, "q": cfg.view_quality}
        if req.kind == "hires":
            return {"kind": "hires", "w": cfg.hires_width, "q": cfg.hires_quality}
        rect = cfg.scenes[req.scene].crops[req.crop]
        return {"kind": "crop", "rect": rect, "q": cfg.crop_quality}

    def run(self) -> None:
        for req in sorted(self.requests, key=lambda r: r.rel_path):
            self._produce(req)
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        CACHE_FILE.write_text(json.dumps(self.new_cache, indent=1), encoding="utf-8")

    def _produce(self, req: ImageRequest) -> None:
        cfg = self.cfg
        scene = cfg.scenes[req.scene]
        src = cfg.source_root / scene.directory / f"{req.variant}.png"
        out = BUILD / req.rel_path
        stat = src.stat()
        params = self._params(req)
        entry = {"src": str(src), "mtime": stat.st_mtime, "bytes": stat.st_size, "params": params}

        cached = self.cache.get(req.rel_path)
        if cached and out.is_file() and _same(cached, entry):
            self.new_cache[req.rel_path] = cached
            self.sizes[req.rel_path] = tuple(cached["out"])
            self.reused += 1
            return

        out.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(src) as im:
            im = im.convert("RGB")
            if req.kind == "crop":
                x, y, w, h = params["rect"]
                if w <= 0 or h <= 0:
                    raise BuildError(
                        f"scene '{scene.key}' crop '{req.crop}': width and height must be "
                        f"positive, got {w}x{h}"
                    )
                if x < 0 or y < 0 or x + w > im.width or y + h > im.height:
                    raise BuildError(
                        f"scene '{scene.key}' crop '{req.crop}' is outside the image: "
                        f"[{x}, {y}, {w}, {h}] does not fit in {im.width}x{im.height} "
                        f"({src.name}). Fix it in {cfg.path.relative_to(ROOT)}."
                    )
                im = im.crop((x, y, x + w, y + h))
            else:
                target = params["w"]
                if im.width != target:
                    height = round(im.height * target / im.width)
                    im = im.resize((target, height), Image.LANCZOS)
            im.save(out, "WEBP", quality=params["q"], method=5)
            entry["out"] = [im.width, im.height]

        self.new_cache[req.rel_path] = entry
        self.sizes[req.rel_path] = tuple(entry["out"])
        self.encoded += 1


def _same(cached: dict, fresh: dict) -> bool:
    return all(cached.get(k) == fresh[k] for k in ("src", "mtime", "bytes", "params"))


# --------------------------------------------------------------------------
# Stage 3 -- Markdown with figure directives
# --------------------------------------------------------------------------


def new_markdown() -> markdown.Markdown:
    return markdown.Markdown(
        extensions=["extra", "attr_list", "sane_lists", "smarty"],
        output_format="html",
    )


def parse_attrs(raw: str, where: str) -> dict[str, str]:
    attrs: dict[str, str] = {}
    consumed = 0
    for m in ATTR_RE.finditer(raw):
        consumed += len(m.group(0))
        val = m.group("val")
        if val[:1] in "\"'" and val[:1] == val[-1:]:
            val = val[1:-1]
        attrs[m.group("key")] = val
    if raw.strip() and consumed < len(raw.replace(" ", "").replace("\t", "")):
        pass  # trailing junk is tolerated; unknown keys are reported by the builders
    return attrs


def truthy(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class Renderer:
    """Turns directives into HTML and Markdown files into page sections."""

    def __init__(self, cfg: Config, images: ImageBuilder):
        self.cfg = cfg
        self.images = images
        self.md = new_markdown()
        self.caption_md = new_markdown()
        self.templates = {
            name: (TEMPLATES / f"{name}.mustache").read_text(encoding="utf-8")
            for name in ("page", "section", "compare", "figure")
        }
        self.widget_seq = 0

    # -- directives -------------------------------------------------------

    def _next_id(self, prefix: str) -> str:
        self.widget_seq += 1
        return f"{prefix}{self.widget_seq}"

    def _side(self, scene: Scene, variant_key: str, attrs: dict, where: str) -> dict:
        variant = self.cfg.variant(variant_key, where)
        crop = attrs.get("crop")
        kind = "crop" if crop else "view"
        url = self.images.request(ImageRequest(scene.key, variant_key, kind, crop), where)
        # The loupe magnifies from the largest source available: for a crop that
        # is the crop itself (already native pixels), otherwise the hires frame.
        loupe_url = url
        if truthy(attrs.get("loupe"), True) and not crop:
            loupe_url = self.images.request(
                ImageRequest(scene.key, variant_key, "hires"), where
            )
        return {
            "url": url,
            "loupe_url": loupe_url,
            "label": variant.label,
            "short": variant.short,
        }

    def _common(self, attrs: dict, body: str, scene: Scene) -> dict:
        crop = bool(attrs.get("crop"))
        # A full frame is displayed well under its native width, so sampling the
        # hires encode at one source pixel per CSS pixel is already a healthy
        # magnification. A crop is displayed at roughly 1:1 already, so the same
        # setting would produce a lens that magnifies nothing -- it needs a real
        # factor, and pixel-doubling is the honest way to show 8-bit output.
        return {
            "scene_title": scene.title,
            "caption": self.caption_md.reset().convert(body.strip()) if body.strip() else "",
            "has_caption": bool(body.strip()),
            "loupe": truthy(attrs.get("loupe"), True),
            "zoom": attrs.get("zoom", "3" if crop else "1"),
            "pixelated": truthy(attrs.get("pixelated"), crop),
        }

    def prepare_compare(self, attrs: dict, body: str, where: str) -> dict:
        for key in ("scene", "left", "right"):
            if key not in attrs:
                raise BuildError(f"{where}: 'compare' needs a '{key}=' attribute")
        scene = self.cfg.scene(attrs["scene"], where)
        ctx = self._common(attrs, body, scene)
        ctx.update(
            {
                "id": self._next_id("cmp"),
                "left": self._side(scene, attrs["left"], attrs, where),
                "right": self._side(scene, attrs["right"], attrs, where),
                "split": attrs.get("split", "50"),
            }
        )
        ctx["_size_of"] = ctx["left"]["url"]
        return ctx

    def prepare_figure(self, attrs: dict, body: str, where: str) -> dict:
        for key in ("scene", "variant"):
            if key not in attrs:
                raise BuildError(f"{where}: 'figure' needs a '{key}=' attribute")
        scene = self.cfg.scene(attrs["scene"], where)
        ctx = self._common(attrs, body, scene)
        ctx["id"] = self._next_id("fig")
        ctx["image"] = self._side(scene, attrs["variant"], attrs, where)
        ctx["_size_of"] = ctx["image"]["url"]
        return ctx

    # -- sections ---------------------------------------------------------

    def render_section(self, path: Path) -> dict:
        text = path.read_text(encoding="utf-8")
        meta: dict = {}
        fm = FRONT_MATTER_RE.match(text)
        if fm:
            meta = yaml.safe_load(fm.group("yaml")) or {}
            text = text[fm.end():]

        # Pull the directives out and resolve them far enough to register every
        # image they need.  The template render waits until after the encode,
        # because that is the only place an intrinsic size comes from.
        pending: list[tuple[str, dict]] = []

        def stash(m: re.Match) -> str:
            name = m.group("name")
            where = f"{path.name}: ::: {name}"
            prepare = getattr(self, f"prepare_{name}", None)
            if prepare is None:
                raise BuildError(
                    f"{where}: unknown directive. Known directives: compare, figure"
                )
            pending.append((name, prepare(parse_attrs(m.group("attrs"), where),
                                          m.group("body"), where)))
            return f"\n\n{TOKEN.format(len(pending) - 1)}\n\n"

        text = DIRECTIVE_RE.sub(stash, text)
        html = self.md.reset().convert(text)

        return {
            "id": meta.get("id", path.stem.split("-", 1)[-1]),
            "title": meta.get("title", ""),
            "nav": meta.get("nav", meta.get("title", "")),
            "in_nav": meta.get("nav") is not False and bool(meta.get("title")),
            "lead": meta.get("lead", ""),
            "has_lead": bool(meta.get("lead")),
            "_html": html,
            "_pending": pending,
        }

    def finish_section(self, section: dict) -> None:
        widgets = []
        for name, ctx in section.pop("_pending"):
            width, height = self.images.sizes.get(ctx.pop("_size_of"), (0, 0))
            ctx["width"], ctx["height"] = width, height
            widgets.append(chevron.render(self.templates[name], ctx))
        section["html"] = TOKEN_RE.sub(lambda m: widgets[int(m.group(1))], section.pop("_html"))


# --------------------------------------------------------------------------
# Stage 4 -- assemble the page
# --------------------------------------------------------------------------


def build() -> None:
    cfg = load_config()
    images = ImageBuilder(cfg)
    renderer = Renderer(cfg, images)

    sources = sorted(p for p in CONTENT.glob("*.md") if not p.name.startswith("_"))
    if not sources:
        raise BuildError(f"no content/*.md files found in {CONTENT.relative_to(ROOT)}")

    # Pass one registers every image the content asks for; the encode then runs
    # once, in bulk, before any template needs an intrinsic size.
    sections = [renderer.render_section(p) for p in sources]
    images.run()
    for section in sections:
        renderer.finish_section(section)

    css = (STATIC / "style.css").read_text(encoding="utf-8")
    js = (STATIC / "app.js").read_text(encoding="utf-8")

    body = "".join(
        chevron.render(renderer.templates["section"], s) for s in sections
    )
    page = chevron.render(
        renderer.templates["page"],
        {
            "site": cfg.site,
            "sections": sections,
            "nav": [s for s in sections if s["in_nav"]],
            "body": body,
            "css": css,
            "js": js,
        },
    )

    BUILD.mkdir(parents=True, exist_ok=True)
    (BUILD / "index.html").write_text(page, encoding="utf-8")

    total = sum(p.stat().st_size for p in ASSETS.rglob("*.webp")) if ASSETS.exists() else 0
    print(
        f"built build/index.html ({len(page) / 1024:.0f} KB), "
        f"{images.encoded} images encoded, {images.reused} reused, "
        f"assets {total / 1024 / 1024:.1f} MB"
    )


def serve(port: int) -> None:
    import functools
    import http.server
    import socketserver

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(BUILD))
    with socketserver.TCPServer(("127.0.0.1", port), handler) as httpd:
        print(f"serving {BUILD.relative_to(ROOT)} at http://127.0.0.1:{port}/  (ctrl-c to stop)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--serve", action="store_true", help="serve build/ after building")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--clean", action="store_true", help="discard build/ first")
    args = ap.parse_args()

    if args.clean and BUILD.exists():
        shutil.rmtree(BUILD)

    try:
        build()
    except BuildError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    if args.serve:
        serve(args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
