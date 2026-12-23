#!/usr/bin/env python3
"""Generate og-cover.png (1200x630) for ToolJaldi share previews.
Run by GitHub Actions (binary files cannot go through the snapshot push)."""
from PIL import Image, ImageDraw, ImageFont
import os

W, H = 1200, 630
img = Image.new("RGB", (W, H), (16, 24, 32))
d = ImageDraw.Draw(img)

def font(size, bold=True):
    paths = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for p in paths:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

# logo tile
d.rounded_rectangle([70, 60, 220, 210], radius=34, fill=(200, 241, 105))
d.polygon([(165, 82), (112, 158), (146, 158), (132, 216), (194, 134), (160, 134)], fill=(16, 24, 32))
d.ellipse([176, 166, 228, 218], fill=(255, 107, 74), outline=(16, 24, 32), width=5)

# wordmark
d.text((70, 250), "Tool", font=font(104), fill=(255, 255, 255))
w = d.textlength("Tool", font=font(104))
d.text((70 + w, 250), "Jaldi", font=font(104), fill=(200, 241, 105))

d.text((74, 385), "193 Free Online Tools, Done Fast", font=font(46), fill=(232, 240, 238))
d.text((74, 455), "Exam Photo • Gulf CV • UAE & India Calculators • PDF • AI", font=font(31, bold=False), fill=(157, 176, 188))
d.text((74, 525), "No sign-up. No uploads. 100% free.", font=font(36), fill=(255, 210, 63))

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "og-cover.png")
img.save(out, "PNG", optimize=True)
print("wrote", out, os.path.getsize(out), "bytes")
