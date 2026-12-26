#!/usr/bin/env python3
"""Generate neutral geometric brand assets for the personal site.

Light mark: rounded glacial-sky to lavender-violet aurora gradient tile with
a minimalist white four-point star.
Dark mark (Apple Dark Icon style): deep midnight smoked-glass tile with subtle
aurora rim highlight and a luminous sky-violet-coral gradient four-point star.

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

BRAND_SKY = (56, 189, 248)  # #38bdf8
BRAND_VIOLET = (139, 92, 246)  # #8b5cf6
BRAND_CORAL = (244, 91, 120)  # #f45b78
WHITE = (255, 255, 255)
INK = (15, 23, 42)  # #0f172a
MUTED = (100, 116, 139)  # #64748b
BG = (244, 247, 252)  # #f4f7fc

RADIUS = 7.5

# Four-point star cubic Bezier segments in a 32x32 viewBox.
STAR_PATH = (
    "M16 5.5C17 11.4 20.6 15 26.5 16C20.6 17 17 20.6 16 26.5"
    "C15 20.6 11.4 17 5.5 16C11.4 15 15 11.4 16 5.5Z"
)

STAR_SEGMENTS = [
    ((16.0, 5.5), (17.0, 11.4), (20.6, 15.0), (26.5, 16.0)),
    ((26.5, 16.0), (20.6, 17.0), (17.0, 20.6), (16.0, 26.5)),
    ((16.0, 26.5), (15.0, 20.6), (11.4, 17.0), (5.5, 16.0)),
    ((5.5, 16.0), (11.4, 15.0), (15.0, 11.4), (16.0, 5.5)),
]


def light_svg() -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">\n'
        "  <defs>\n"
        '    <linearGradient id="aurora-light-bg" x1="1" y1="0" x2="31" y2="32" gradientUnits="userSpaceOnUse">\n'
        '      <stop offset="0%" stop-color="#38bdf8"/>\n'
        '      <stop offset="48%" stop-color="#60a5fa"/>\n'
        '      <stop offset="100%" stop-color="#8b5cf6"/>\n'
        "    </linearGradient>\n"
        '    <linearGradient id="aurora-light-sheen" x1="0" y1="0" x2="22" y2="22" gradientUnits="userSpaceOnUse">\n'
        '      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>\n'
        '      <stop offset="60%" stop-color="#ffffff" stop-opacity="0"/>\n'
        "    </linearGradient>\n"
        "  </defs>\n"
        f'  <rect width="32" height="32" rx="{RADIUS:g}" fill="url(#aurora-light-bg)"/>\n'
        f'  <rect width="32" height="32" rx="{RADIUS:g}" fill="url(#aurora-light-sheen)"/>\n'
        f'  <path d="{STAR_PATH}" fill="#ffffff"/>\n'
        "</svg>\n"
    )


def dark_svg() -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">\n'
        "  <defs>\n"
        '    <linearGradient id="aurora-dark-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">\n'
        '      <stop offset="0%" stop-color="#141c33"/>\n'
        '      <stop offset="52%" stop-color="#12162b"/>\n'
        '      <stop offset="100%" stop-color="#1d1433"/>\n'
        "    </linearGradient>\n"
        '    <radialGradient id="aurora-dark-halo" cx="50%" cy="50%" r="54%">\n'
        '      <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.34"/>\n'
        '      <stop offset="58%" stop-color="#38bdf8" stop-opacity="0.12"/>\n'
        '      <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>\n'
        "    </radialGradient>\n"
        '    <linearGradient id="aurora-dark-rim" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">\n'
        '      <stop offset="0%" stop-color="#bae6fd" stop-opacity="0.38"/>\n'
        '      <stop offset="52%" stop-color="#c4b5fd" stop-opacity="0.24"/>\n'
        '      <stop offset="100%" stop-color="#fda4af" stop-opacity="0.30"/>\n'
        "    </linearGradient>\n"
        '    <linearGradient id="aurora-dark-star" x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">\n'
        '      <stop offset="0%" stop-color="#7dd3fc"/>\n'
        '      <stop offset="52%" stop-color="#c4b5fd"/>\n'
        '      <stop offset="100%" stop-color="#fda4af"/>\n'
        "    </linearGradient>\n"
        "  </defs>\n"
        f'  <rect width="32" height="32" rx="{RADIUS:g}" fill="url(#aurora-dark-bg)"/>\n'
        f'  <rect width="32" height="32" rx="{RADIUS:g}" fill="url(#aurora-dark-halo)"/>\n'
        '  <rect x="0.6" y="0.6" width="30.8" height="30.8" rx="7" stroke="url(#aurora-dark-rim)" stroke-width="1.2"/>\n'
        f'  <path d="{STAR_PATH}" fill="url(#aurora-dark-star)"/>\n'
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


def lerp_color(
    c1: tuple[int, int, int], c2: tuple[int, int, int], t: float
) -> tuple[int, int, int]:
    return (
        int(round(c1[0] + (c2[0] - c1[0]) * t)),
        int(round(c1[1] + (c2[1] - c1[1]) * t)),
        int(round(c1[2] + (c2[2] - c1[2]) * t)),
    )


def raster_gradient(size: int) -> Image.Image:
    scale = 4
    big = size * scale
    grad = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    px = grad.load()
    denom = max(1, (big - 1) * 2)
    for y in range(big):
        for x in range(big):
            t = (x + y) / denom
            r, g, b = lerp_color(BRAND_SKY, BRAND_VIOLET, t)
            px[x, y] = (r, g, b, 255)

    mask = Image.new("L", (big, big), 0)
    mask_draw = ImageDraw.Draw(mask)
    unit = big / 32.0
    mask_draw.rounded_rectangle(
        (0, 0, big - 1, big - 1), radius=RADIUS * unit, fill=255
    )

    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    img.paste(grad, (0, 0), mask)
    draw = ImageDraw.Draw(img)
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
    mark = raster_gradient(140)
    img.paste(mark, (96, 245), mark)

    # Three-stop Sunrise Aurora top hairline
    bar_x0, bar_x1 = 96, 1104
    width = bar_x1 - bar_x0
    for dx in range(width):
        t = dx / max(1, width - 1)
        if t < 0.5:
            col = lerp_color(BRAND_SKY, BRAND_VIOLET, t * 2.0)
        else:
            col = lerp_color(BRAND_VIOLET, BRAND_CORAL, (t - 0.5) * 2.0)
        draw.line(((bar_x0 + dx, 96), (bar_x0 + dx, 100)), fill=col)

    title_font = font(
        [
            r"C:\Windows\Fonts\arialbd.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ],
        74,
    )
    sub_font = font(
        [
            r"C:\Windows\Fonts\arial.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf",
        ],
        32,
    )

    draw.text((280, 248), "Personal Site", font=title_font, fill=INK)
    draw.text((284, 356), "Timeline · Explore · Notes", font=sub_font, fill=MUTED)
    return img


def main() -> None:
    images_dir = STATIC / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    (images_dir / "logo.svg").write_text(light_svg(), encoding="utf-8")
    (images_dir / "logo-dark.svg").write_text(dark_svg(), encoding="utf-8")
    (STATIC / "favicon.svg").write_text(light_svg(), encoding="utf-8")

    for size in (16, 32):
        raster_gradient(size).save(STATIC / f"favicon-{size}x{size}.png")
    raster_gradient(180).save(STATIC / "apple-touch-icon.png")
    raster_gradient(192).save(STATIC / "android-chrome-192x192.png")
    raster_gradient(512).save(STATIC / "android-chrome-512x512.png")

    raster_gradient(256).save(
        STATIC / "favicon.ico",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )

    og_image().save(images_dir / "og.png", optimize=True)

    print("brand assets written to", STATIC)


if __name__ == "__main__":
    main()
