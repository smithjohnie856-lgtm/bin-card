"""Makes launcher icons from assets/icon/icon.png.
Usage: python tools/make_icons.py android|windows
"""
import os
import sys

from PIL import Image, ImageDraw

SRC = os.path.join("assets", "icon", "icon.png")


def square(img, size, pad=0.0, bg=(255, 255, 255, 0)):
    img = img.convert("RGBA")
    inner = max(1, int(size * (1 - 2 * pad)))
    ratio = min(inner / img.width, inner / img.height)
    w, h = max(1, int(img.width * ratio)), max(1, int(img.height * ratio))
    img = img.resize((w, h), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), bg)
    canvas.paste(img, ((size - w) // 2, (size - h) // 2), img)
    return canvas


def android(src):
    res = os.path.join("android", "app", "src", "main", "res")
    dens = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for name, px in dens.items():
        d = os.path.join(res, "mipmap-" + name)
        os.makedirs(d, exist_ok=True)
        white = (255, 255, 255, 255)
        sq = square(src, px, pad=0.08, bg=white)
        sq.save(os.path.join(d, "ic_launcher.png"))
        # round
        rnd = square(src, px, pad=0.14, bg=white)
        mask = Image.new("L", (px, px), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, px - 1, px - 1), fill=255)
        out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        out.paste(rnd, (0, 0), mask)
        out.save(os.path.join(d, "ic_launcher_round.png"))
        # adaptive foreground (108dp canvas, logo inside safe zone)
        fpx = int(px * 108 / 48)
        square(src, fpx, pad=0.27).save(os.path.join(d, "ic_launcher_foreground.png"))
    v26 = os.path.join(res, "mipmap-anydpi-v26")
    os.makedirs(v26, exist_ok=True)
    xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        "</adaptive-icon>\n"
    )
    for n in ("ic_launcher.xml", "ic_launcher_round.xml"):
        open(os.path.join(v26, n), "w", encoding="utf-8").write(xml)
    vals = os.path.join(res, "values")
    os.makedirs(vals, exist_ok=True)
    open(os.path.join(vals, "ic_launcher_background.xml"), "w", encoding="utf-8").write(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        '    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n'
    )
    print("Android icons done")


def windows(src):
    d = os.path.join("windows", "runner", "resources")
    os.makedirs(d, exist_ok=True)
    big = square(src, 256, pad=0.04)
    big.save(os.path.join(d, "app_icon.ico"),
             sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("Windows icon done")


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else ""
    image = Image.open(SRC)
    if target == "android":
        android(image)
    elif target == "windows":
        windows(image)
    else:
        sys.exit("usage: make_icons.py android|windows")
