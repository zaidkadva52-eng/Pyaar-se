"""Colour-grade and crop the product photos into one consistent set.

Run from the website folder after the raw images are in
/usr/tmp/opencode/gen:

    python3 tools/grade_photos.py

Output: assets/img/photos/<slug>.jpg at 1000x1250, 4:5.
"""

from pathlib import Path
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import numpy as np

SRC = Path("/data/user/0/ai.antigem/files/usr/tmp/opencode/gen")
OUT = Path("assets/img/photos")
NAMES = ["bouquet", "gajra", "bow", "keychain", "pot", "tote"]
W, H = 1000, 1250


def crop_45(im):
    w, h = im.size
    target = W / H
    if w / h > target:
        new_w = int(h * target)
        left = (w - new_w) // 2
        im = im.crop((left, 0, left + new_w, h))
    else:
        new_h = int(w / target)
        top = int((h - new_h) * 0.42)
        im = im.crop((0, top, w, top + new_h))
    return im.resize((W, H), Image.LANCZOS)


def grade(im):
    # Gentle contrast, then a warm filmic curve.
    im = ImageOps.autocontrast(im, cutoff=0.5)
    arr = np.asarray(im).astype(np.float32) / 255.0

    # Lift the shadows a touch so nothing goes muddy.
    arr = arr * 0.94 + 0.028

    # Warm balance: cream highlights, coffee shadows.
    arr[..., 0] *= 1.035
    arr[..., 1] *= 1.005
    arr[..., 2] *= 0.945

    # Soft S-curve.
    arr = np.clip(arr, 0, 1)
    arr = arr * arr * (3 - 2 * arr) * 0.35 + arr * 0.65

    im = Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8))
    im = ImageEnhance.Color(im).enhance(0.92)
    im = ImageEnhance.Sharpness(im).enhance(1.04)
    return im


def vignette(im, strength=0.12):
    w, h = im.size
    y, x = np.ogrid[:h, :w]
    cx, cy = w / 2, h / 2
    d = np.sqrt(((x - cx) / cx) ** 2 + ((y - cy) / cy) ** 2)
    mask = np.clip(1 - strength * np.clip((d - 0.55) / 0.65, 0, 1) ** 1.4, 0, 1)
    arr = np.asarray(im).astype(np.float32)
    arr *= mask[..., None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def grain(im, amount=3.2):
    arr = np.asarray(im).astype(np.float32)
    rng = np.random.default_rng(7)
    noise = rng.normal(0, amount, arr.shape[:2])
    arr += noise[..., None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name in NAMES:
        src = SRC / f"{name}.jpg"
        if not src.exists():
            print("missing", src)
            continue
        im = Image.open(src).convert("RGB")
        w, h = im.size
        # The Pollinations free tier stamps a small mark in the bottom-right.
        im = im.crop((0, 0, w, h - 27))
        im = crop_45(im)
        im = grade(im)
        im = vignette(im)
        im = grain(im)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=48, threshold=2))
        out = OUT / f"{name}.jpg"
        im.save(out, "JPEG", quality=86, optimize=True, progressive=True)
        print(out, out.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
