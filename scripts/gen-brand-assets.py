#!/usr/bin/env python3
"""Generate neutral geometric brand assets for the personal site.

The mark is a rounded light-blue gradient square containing a minimalist
white four-point star (no letters or project identifiers).

Run from the repository root:

    python scripts/gen-brand-assets.py

Requires Pillow. Outputs are committed, so this only needs to run when the
mark or the brand colour changes.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"

BRAND = (56, 189, 248)  # #38bdf8
BRAND_DARK = (59, 130, 246)  # #3b82f6
WHITE = (255, 255, 255)
INK = (15, 23, 42)  # #0f172a
MUTED = (100, 116, 139)  # #64748b
BG = (242, 248, 253)  # #f2f8fd

RADIUS = 7.0

# Four-point star cubic Bezier segments in a 32x32 viewBox.
STAR_SEGMENTS = [
    ((16.0, 5.5), (17.0, 11.4), (20.6, 15.0), (26.5, 16.0)),
    ((26.5, 16.0), (20.6, 17.0), (17.0, 20.6), (16.0, 26.5)),
    ((16.0, 26.5), (15.0, 20.6), (11.4, 17.0), (5.5, 16.0)),
    ((5.5, 16.0), (11.4, 15.0), (15.0, 11.4), (16.0, 5.5)),
]


def svg(start: str, mid: str, end: str, grad_id: str = "sky-grad") -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">\n'
        "  <defs>\n"
        f'    <linearGradient id="{grad_id}" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">\n'
        f'      <stop offset="0%" stop-color="{start}"/>\n'
        f'      <stop offset="50%" stop-color="{mid}"/>\n'
        f'      <stop offset="100%" stop-color="{end}"/>\n'
        "    </linearGradient>\n"
        "  </defs>\n"
        f'  <rect width="32" height="32" rx="{RADIUS:g}" fill="url(#{grad_id})"/>\n'
        '  <path d="M16 5.5C17 11.4 20.6 15 26.5 16C20.6 17 17 20.6 16 26.5'
        'C15 20.6 11.4 17 5.5 16C11.4 15 15 11.4 16 5.5Z" fill="#fff"/>\n'
        "</svg>\n"
    )


def sample_star(unit: float, steps: int = 32) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for p0, p1, p2, p3 in STAR_SEGMENTS:
        for i in range(steps):
            t = i / steps
            mt = 1.0 - t
            x = (
                mt**3 * p0[0]
                + 3 * mt**2 * t * p1[0]
                + 3 * mt * t**2 * p2[0]
                + t**3 * p3[0]
            )
            y = (
                mt**3 * p0[1]
                + 3 * mt**2 * t * p1[1]
                + 3 * mt * t**2 * p2[1]
                + t**3 * p3[1]
            )
            pts.append((x * unit, y * unit))
    return pts


def raster(size: int, fill: tuple[int, int, int]) -> Image.Image:
    scale = 8
    big = size * scale
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    unit = big / 32.0
    draw.rounded_rectangle(
        (0, 0, big - 1, big - 1), radius=RADIUS * unit, fill=fill + (255,)
    )
    draw.polygon(sample_star(unit), fill=WHITE + (255,))
    return img.resize((size, size), Image.LANCZOS)


def font(paths: list[str], size: int) -> ImageFont.FreeTypeFont:
    for candidate in paths:
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default(size=size)


def og_image() -> Image.Image:
    img = Image.new("RGB", (1200, 630), BG)
    draw = ImageDraw.Draw(img)
    mark = raster(140, BRAND)
    img.paste(mark, (96, 245), mark)
    draw.rectangle((96, 96, 1104, 100), fill=BRAND)

    title_font = font(
        [r"C:\Windows\Fonts\arialbd.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"],
        74,
    )
    sub_font = font(
        [r"C:\Windows\Fonts\arial.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf"],
        32,
    )

    draw.text((280, 248), "Personal Site", font=title_font, fill=INK)
    draw.text((284, 356), "Timeline · Explore · Notes", font=sub_font, fill=MUTED)
    return img


def main() -> None:
    images_dir = STATIC / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    (images_dir / "logo.svg").write_text(svg("#7dd3fc", "#38bdf8", "#2563eb"), encoding="utf-8")
    (images_dir / "logo-dark.svg").write_text(svg("#93e4ff", "#38bdf8", "#3b82f6", "sky-grad-dark"), encoding="utf-8")
    (STATIC / "favicon.svg").write_text(svg("#7dd3fc", "#38bdf8", "#2563eb"), encoding="utf-8")

    for size in (16, 32):
        raster(size, BRAND).save(STATIC / f"favicon-{size}x{size}.png")
    raster(180, BRAND).save(STATIC / "apple-touch-icon.png")
    raster(192, BRAND).save(STATIC / "android-chrome-192x192.png")
    raster(512, BRAND).save(STATIC / "android-chrome-512x512.png")

    raster(256, BRAND).save(
        STATIC / "favicon.ico",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )

    og_image().save(images_dir / "og.png", optimize=True)

    print("brand assets written to", STATIC)


if __name__ == "__main__":
    main()
