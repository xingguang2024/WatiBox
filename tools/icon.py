#!/usr/bin/env python3
"""Draws assets/app-icon.png: the menu-bar glyph (a speech bubble with three
dots) on Wati's green, at 1024x1024. Redrawn at 4x and downsampled so the
rounded corners and the dots come out clean.

    python3 tools/icon.py
"""

from PIL import Image, ImageDraw

S = 4096  # drawn at 4x, then scaled to 1024
OUT = "assets/app-icon.png"
SIZE = 1024

GREEN_TOP = (52, 208, 111)
GREEN_BOTTOM = (18, 158, 76)
DOT = (24, 150, 84)


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def main() -> None:
    # The squircle: a vertical gradient, clipped by a rounded rectangle.
    gradient = Image.new("RGB", (1, S))
    for y in range(S):
        t = y / (S - 1)
        gradient.putpixel(
            (0, y),
            tuple(round(GREEN_TOP[i] + (GREEN_BOTTOM[i] - GREEN_TOP[i]) * t) for i in range(3)),
        )
    canvas = gradient.resize((S, S), Image.BILINEAR)
    canvas.putalpha(rounded_mask(S, round(S * 0.225)))

    draw = ImageDraw.Draw(canvas)

    # The bubble, in the same proportions as assets/tray.svg.
    box = (round(S * 0.235), round(S * 0.288), round(S * 0.765), round(S * 0.655))
    draw.rounded_rectangle(box, radius=round(S * 0.10), fill=(255, 255, 255))
    # The tail starts clear of the corner radius and overlaps the bubble by a
    # few pixels, so the two shapes meet without a step.
    tail = [
        (round(S * 0.435), box[3] - round(S * 0.012)),
        (round(S * 0.435), round(S * 0.762)),
        (round(S * 0.588), box[3] - round(S * 0.012)),
    ]
    draw.polygon(tail, fill=(255, 255, 255))

    # The three dots.
    r = round(S * 0.042)
    cy = round((box[1] + box[3]) / 2) - round(S * 0.006)
    for cx in (0.375, 0.5, 0.625):
        x = round(S * cx)
        draw.ellipse((x - r, cy - r, x + r, cy + r), fill=DOT)

    canvas.resize((SIZE, SIZE), Image.LANCZOS).convert("RGB").save(OUT, optimize=True)
    print(f"{OUT}: {SIZE}x{SIZE}")


if __name__ == "__main__":
    main()
