#!/usr/bin/env python3
"""
SOLARIS BAY — Procedural PBR Texture Generator
Generates tileable Albedo, Normal, Roughness, and Night-Emissive maps
plus original Solaris Bay graphic billboards in public/textures/.
"""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "textures")
os.makedirs(OUT_DIR, exist_ok=True)

rng = np.random.default_rng(42)


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> Image.Image:
    """Convert a 2D float heightmap [0..1] into a tangent-space normal map PNG."""
    h = height.astype(np.float32)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(h)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nx /= length
    ny /= length
    nz /= length
    rgb = np.stack([
        ((nx * 0.5 + 0.5) * 255).clip(0, 255),
        ((ny * 0.5 + 0.5) * 255).clip(0, 255),
        ((nz * 0.5 + 0.5) * 255).clip(0, 255),
    ], axis=-1).astype(np.uint8)
    return Image.fromarray(rgb, mode="RGB")


def tileable_noise(size: int, scale: int = 8) -> np.ndarray:
    """Simple smooth tileable value noise via FFT low-pass filtering."""
    raw = rng.random((size, size)).astype(np.float32)
    f = np.fft.fft2(raw)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]
    dist = np.sqrt(fx * fx + fy * fy)
    filt = np.exp(-((dist * size / max(scale, 1)) ** 2))
    out = np.real(np.fft.ifft2(f * filt))
    out = (out - out.min()) / (out.max() - out.min() + 1e-6)
    return out


def gen_asphalt():
    size = 512
    coarse = tileable_noise(size, 6)
    medium = tileable_noise(size, 24)
    fine = rng.random((size, size)).astype(np.float32)

    h = coarse * 0.25 + medium * 0.35 + fine * 0.40
    # Subtle wear streaks along V (traffic direction)
    x = np.linspace(0, 2 * np.pi, size, endpoint=False)
    tire_wear = 0.5 + 0.5 * np.sin(x * 2 - 0.6) ** 2
    tire_wear = np.tile(tire_wear[None, :], (size, 1))

    base = 44 + h * 26 - tire_wear * 7
    r = (base * 1.00).clip(0, 255)
    g = (base * 1.01).clip(0, 255)
    b = (base * 1.05).clip(0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "asphalt_albedo.png"))

    rough = (190 + (1.0 - tire_wear) * 35 + (fine - 0.5) * 30).clip(90, 250).astype(np.uint8)
    Image.fromarray(rough, "L").save(os.path.join(OUT_DIR, "asphalt_roughness.png"))

    height_to_normal(h, strength=1.8).save(os.path.join(OUT_DIR, "asphalt_normal.png"))


def gen_sidewalk():
    size = 512
    noise = tileable_noise(size, 10) * 0.5 + tileable_noise(size, 40) * 0.5
    fine = rng.random((size, size)).astype(np.float32) * 0.15
    h = np.ones((size, size), dtype=np.float32) * 0.75 + noise * 0.15 + fine * 0.10

    # Coastal warm travertine stone grid (4x4 slabs)
    step = size // 4
    grout = np.zeros((size, size), dtype=np.float32)
    for i in range(4):
        p = i * step
        grout[p:p + 4, :] = 1.0
        grout[:, p:p + 4] = 1.0
    # Slight per-tile tonal shift
    tile_tone = np.zeros((size, size), dtype=np.float32)
    for ty in range(4):
        for tx in range(4):
            val = rng.uniform(-9, 9)
            tile_tone[ty * step:(ty + 1) * step, tx * step:(tx + 1) * step] = val

    h = h - grout * 0.45
    r = (212 + tile_tone + (noise - 0.5) * 18 - grout * 55).clip(0, 255)
    g = (196 + tile_tone + (noise - 0.5) * 16 - grout * 52).clip(0, 255)
    b = (172 + tile_tone + (noise - 0.5) * 15 - grout * 48).clip(0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "sidewalk_albedo.png"))
    height_to_normal(h, strength=2.6).save(os.path.join(OUT_DIR, "sidewalk_normal.png"))


def gen_sand():
    size = 512
    n1 = tileable_noise(size, 8)
    n2 = tileable_noise(size, 32)
    y = np.linspace(0, 2 * np.pi * 6, size, endpoint=False)[:, None]
    x = np.linspace(0, 2 * np.pi * 2, size, endpoint=False)[None, :]
    ripples = 0.5 + 0.5 * np.sin(y + np.sin(x) * 1.4 + n1 * 2.5)
    h = ripples * 0.45 + n1 * 0.35 + n2 * 0.20

    r = (232 + (h - 0.5) * 28).clip(0, 255)
    g = (204 + (h - 0.5) * 26).clip(0, 255)
    b = (150 + (h - 0.5) * 24).clip(0, 255)
    Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), "RGB").save(
        os.path.join(OUT_DIR, "sand_albedo.png")
    )
    height_to_normal(h, strength=1.6).save(os.path.join(OUT_DIR, "sand_normal.png"))


def gen_grass():
    size = 512
    n1 = tileable_noise(size, 6)
    n2 = tileable_noise(size, 28)
    n3 = rng.random((size, size)).astype(np.float32)
    h = n1 * 0.4 + n2 * 0.35 + n3 * 0.25

    r = (76 + (n1 - 0.5) * 28 + (n3 - 0.5) * 14).clip(0, 255)
    g = (134 + (n1 - 0.5) * 34 + (n2 - 0.5) * 20).clip(0, 255)
    b = (62 + (n1 - 0.5) * 18).clip(0, 255)
    Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), "RGB").save(
        os.path.join(OUT_DIR, "grass_albedo.png")
    )
    height_to_normal(h, strength=1.5).save(os.path.join(OUT_DIR, "grass_normal.png"))


def gen_facade_artdeco():
    """Warm Mediterranean / Art Deco stucco facade with recessed windows, cornices & night glow."""
    w, h = 512, 512
    albedo = Image.new("RGB", (w, h), (226, 186, 152))
    emissive = Image.new("RGB", (w, h), (0, 0, 0))
    draw_a = ImageDraw.Draw(albedo)
    draw_e = ImageDraw.Draw(emissive)

    # Subtle stucco grain
    arr = np.array(albedo, dtype=np.float32)
    grain = (tileable_noise(512, 24) - 0.5) * 18
    arr += grain[:, :, None]
    albedo = Image.fromarray(arr.clip(0, 255).astype(np.uint8))
    draw_a = ImageDraw.Draw(albedo)

    cols, rows = 4, 4
    cw, ch = w // cols, h // rows
    for row in range(rows):
        y0 = row * ch
        # Horizontal decorative Art Deco band / cornice
        draw_a.rectangle([0, y0, w, y0 + 10], fill=(244, 232, 214))
        draw_a.rectangle([0, y0 + 10, w, y0 + 14], fill=(176, 128, 98))
        for col in range(cols):
            x0 = col * cw
            wx1, wy1 = x0 + 22, y0 + 28
            wx2, wy2 = x0 + cw - 22, y0 + ch - 22
            # Outer trim frame
            draw_a.rectangle([wx1 - 6, wy1 - 6, wx2 + 6, wy2 + 6], fill=(240, 226, 206))
            # Recessed sill
            draw_a.rectangle([wx1 - 10, wy2 + 2, wx2 + 10, wy2 + 12], fill=(208, 178, 150))
            # Glass interior
            lit = rng.random() < 0.62
            if lit:
                warm = (rng.integers(235, 255), rng.integers(190, 230), rng.integers(110, 165))
                draw_a.rectangle([wx1, wy1, wx2, wy2], fill=(78, 96, 112))
                draw_e.rectangle([wx1 + 3, wy1 + 3, wx2 - 3, wy2 - 3], fill=warm)
                # Subtle blinds lines in emissive
                for by in range(wy1 + 8, wy2 - 4, 12):
                    draw_e.line([wx1 + 3, by, wx2 - 3, by], fill=(int(warm[0] * 0.7), int(warm[1] * 0.7), int(warm[2] * 0.7)), width=2)
            else:
                draw_a.rectangle([wx1, wy1, wx2, wy2], fill=(42, 58, 72))
            # Mullion crossbars
            mx = (wx1 + wx2) // 2
            my = (wy1 + wy2) // 2
            draw_a.line([mx, wy1, mx, wy2], fill=(232, 218, 198), width=4)
            draw_a.line([wx1, my, wx2, my], fill=(232, 218, 198), width=4)
            draw_e.line([mx, wy1, mx, wy2], fill=(0, 0, 0), width=4)
            draw_e.line([wx1, my, wx2, my], fill=(0, 0, 0), width=4)

    albedo.save(os.path.join(OUT_DIR, "facade_artdeco_albedo.png"))
    emissive.save(os.path.join(OUT_DIR, "facade_artdeco_emissive.png"))


def gen_facade_glass():
    """Downtown high-rise reflective curtain wall with spandrels & warm/cool lit office floors."""
    w, h = 512, 512
    albedo = Image.new("RGB", (w, h), (38, 62, 82))
    emissive = Image.new("RGB", (w, h), (0, 0, 0))
    rough = Image.new("L", (w, h), 40)
    da = ImageDraw.Draw(albedo)
    de = ImageDraw.Draw(emissive)
    dr = ImageDraw.Draw(rough)

    cols, rows = 6, 8
    cw, ch = w // cols, h // rows
    for row in range(rows):
        y0 = row * ch
        # Metallic concrete/steel floor spandrel
        da.rectangle([0, y0, w, y0 + 14], fill=(64, 78, 92))
        dr.rectangle([0, y0, w, y0 + 14], fill=170)
        floor_lit_prob = rng.uniform(0.25, 0.85)
        for col in range(cols):
            x0 = col * cw
            gx1, gy1 = x0 + 5, y0 + 16
            gx2, gy2 = x0 + cw - 5, y0 + ch - 3
            # Reflective sky-tinted glass gradient
            tint = rng.integers(-8, 10)
            da.rectangle([gx1, gy1, gx2, gy2], fill=(54 + tint, 96 + tint, 124 + tint))
            dr.rectangle([gx1, gy1, gx2, gy2], fill=28)
            if rng.random() < floor_lit_prob:
                if rng.random() < 0.7:
                    ec = (rng.integers(230, 255), rng.integers(195, 225), rng.integers(125, 165))
                else:
                    ec = (rng.integers(135, 175), rng.integers(215, 245), rng.integers(240, 255))
                de.rectangle([gx1 + 2, gy1 + 3, gx2 - 2, gy2 - 2], fill=ec)
            # Vertical mullion
            da.rectangle([x0, y0, x0 + 4, y0 + ch], fill=(44, 54, 66))
            dr.rectangle([x0, y0, x0 + 4, y0 + ch], fill=140)

    albedo.save(os.path.join(OUT_DIR, "facade_glass_albedo.png"))
    emissive.save(os.path.join(OUT_DIR, "facade_glass_emissive.png"))
    rough.save(os.path.join(OUT_DIR, "facade_glass_roughness.png"))


def gen_facade_residential():
    """Hillside & Coastal residential cream-terracotta apartments with warm wooden shutters."""
    w, h = 512, 512
    albedo = Image.new("RGB", (w, h), (236, 224, 204))
    emissive = Image.new("RGB", (w, h), (0, 0, 0))
    arr = np.array(albedo, dtype=np.float32) + ((tileable_noise(512, 20) - 0.5) * 16)[:, :, None]
    albedo = Image.fromarray(arr.clip(0, 255).astype(np.uint8))
    da = ImageDraw.Draw(albedo)
    de = ImageDraw.Draw(emissive)

    cols, rows = 4, 4
    cw, ch = w // cols, h // rows
    for row in range(rows):
        y0 = row * ch
        da.rectangle([0, y0 + ch - 8, w, y0 + ch], fill=(198, 126, 92))
        for col in range(cols):
            x0 = col * cw
            wx1, wy1 = x0 + 28, y0 + 24
            wx2, wy2 = x0 + cw - 28, y0 + ch - 26
            # Wooden coastal shutters
            da.rectangle([wx1 - 14, wy1, wx1 - 2, wy2], fill=(64, 118, 114))
            da.rectangle([wx2 + 2, wy1, wx2 + 14, wy2], fill=(64, 118, 114))
            da.rectangle([wx1, wy1, wx2, wy2], fill=(48, 62, 74))
            if rng.random() < 0.55:
                warm = (255, rng.integers(190, 225), rng.integers(115, 150))
                de.rectangle([wx1 + 3, wy1 + 3, wx2 - 3, wy2 - 3], fill=warm)
            # Balcony railing across bottom third
            for bx in range(wx1 - 10, wx2 + 11, 8):
                da.line([bx, wy2 - 18, bx, wy2 + 6], fill=(42, 46, 52), width=2)
            da.line([wx1 - 12, wy2 - 18, wx2 + 12, wy2 - 18], fill=(42, 46, 52), width=3)

    albedo.save(os.path.join(OUT_DIR, "facade_residential_albedo.png"))
    emissive.save(os.path.join(OUT_DIR, "facade_residential_emissive.png"))


def gen_facade_industrial():
    """Port Solaris corrugated metal & weathered concrete warehouse facade."""
    w, h = 512, 512
    x = np.linspace(0, 2 * np.pi * 32, w, endpoint=False)
    ribs = 0.5 + 0.5 * np.sin(x)
    ribs2d = np.tile(ribs[None, :], (h, 1))
    rust = tileable_noise(512, 8)

    r = (118 + ribs2d * 24 + (rust > 0.72) * 35).clip(0, 255)
    g = (126 + ribs2d * 24 - (rust > 0.72) * 10).clip(0, 255)
    b = (134 + ribs2d * 24 - (rust > 0.72) * 32).clip(0, 255)
    img = Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), "RGB")
    da = ImageDraw.Draw(img)

    # Lower concrete plinth + hazard stripe
    da.rectangle([0, h - 84, w, h], fill=(96, 100, 104))
    for sx in range(-64, w + 64, 32):
        da.polygon([(sx, h - 98), (sx + 16, h - 98), (sx + 4, h - 82), (sx - 12, h - 82)], fill=(235, 180, 32))
    # Upper clerestory industrial windows
    for col in range(4):
        wx1 = col * 128 + 16
        da.rectangle([wx1, 48, wx1 + 96, 106], fill=(40, 56, 66), outline=(58, 64, 70), width=4)

    img.save(os.path.join(OUT_DIR, "facade_industrial_albedo.png"))
    height_to_normal(ribs2d * 0.8 + rust * 0.2, strength=2.4).save(
        os.path.join(OUT_DIR, "facade_industrial_normal.png")
    )


def gen_facade_commercial():
    """Vibrant Mid-Town / Boardwalk storefront with glowing neon signage & striped awnings."""
    w, h = 512, 512
    albedo = Image.new("RGB", (w, h), (218, 198, 180))
    emissive = Image.new("RGB", (w, h), (0, 0, 0))
    da = ImageDraw.Draw(albedo)
    de = ImageDraw.Draw(emissive)

    # Upper 3 floors
    for row in range(3):
        y0 = row * 116
        da.rectangle([0, y0, w, y0 + 8], fill=(242, 232, 220))
        for col in range(4):
            x0 = col * 128
            wx1, wy1, wx2, wy2 = x0 + 20, y0 + 22, x0 + 108, y0 + 98
            da.rectangle([wx1, wy1, wx2, wy2], fill=(56, 78, 96), outline=(245, 236, 224), width=4)
            if rng.random() < 0.7:
                ec = (255, rng.integers(190, 230), rng.integers(120, 170))
                de.rectangle([wx1 + 4, wy1 + 4, wx2 - 4, wy2 - 4], fill=ec)

    # Neon trim band above shopfront
    da.rectangle([0, 350, w, 376], fill=(24, 30, 42))
    de.rectangle([16, 358, 220, 368], fill=(255, 86, 128))
    de.rectangle([260, 358, 496, 368], fill=(52, 238, 224))

    # Striped awning + bright glass storefront
    for i in range(16):
        c = (214, 72, 64) if i % 2 == 0 else (246, 238, 226)
        da.rectangle([i * 32, 376, (i + 1) * 32, 408], fill=c)
    da.rectangle([0, 408, w, h], fill=(42, 52, 64))
    for i in range(4):
        sx1 = i * 128 + 12
        da.rectangle([sx1, 418, sx1 + 104, h - 10], fill=(140, 175, 190))
        de.rectangle([sx1 + 4, 422, sx1 + 100, h - 14], fill=(255, 215, 145))

    albedo.save(os.path.join(OUT_DIR, "facade_commercial_albedo.png"))
    emissive.save(os.path.join(OUT_DIR, "facade_commercial_emissive.png"))


def gen_billboards():
    """Three crisp original Solaris Bay highway/downtown billboards."""
    specs = [
        ("billboard_1.png", (18, 28, 48), (255, 118, 62), (46, 228, 214), "SOLARIS FM 104.5", "SUNSET SYNTHWAVE • ALL NIGHT LONG"),
        ("billboard_2.png", (24, 20, 26), (242, 186, 48), (255, 88, 92), "VEGA BAY CUSTOMS", "TURBO TUNING • RESPRAY • NO QUESTIONS"),
        ("billboard_3.png", (12, 52, 68), (255, 210, 102), (96, 240, 220), "PLAYA SOLARIS", "MARINA • YACHT CLUB • OCEANVIEW VILLAS"),
    ]
    for filename, bg, accent1, accent2, title, sub in specs:
        w, h = 512, 256
        img = Image.new("RGB", (w, h), bg)
        d = ImageDraw.Draw(img)
        # Sunset gradient stripes
        for y in range(h):
            t = y / h
            r = int(bg[0] * (1 - t * 0.35) + accent1[0] * (t * 0.22))
            g = int(bg[1] * (1 - t * 0.35) + accent1[1] * (t * 0.18))
            b = int(bg[2] * (1 - t * 0.35) + accent2[2] * (t * 0.20))
            d.line([0, y, w, y], fill=(r, g, b))
        # Retro sun disc graphic on right
        d.ellipse([360, 28, 484, 152], fill=accent1)
        for sy in range(88, 154, 10):
            d.rectangle([356, sy, 490, sy + 4], fill=bg)
        # Decorative border frame
        d.rectangle([10, 10, w - 10, h - 10], outline=accent2, width=4)
        d.rectangle([28, 148, 336, 154], fill=accent1)

        try:
            font_big = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34)
            font_sub = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 15)
        except Exception:
            font_big = ImageFont.load_default()
            font_sub = ImageFont.load_default()

        d.text((30, 62), title, fill=(255, 250, 240), font=font_big)
        d.text((30, 174), sub, fill=accent2, font=font_sub)
        img.save(os.path.join(OUT_DIR, filename))


if __name__ == "__main__":
    print("Generating Solaris Bay procedural PBR textures...")
    gen_asphalt()
    gen_sidewalk()
    gen_sand()
    gen_grass()
    gen_facade_artdeco()
    gen_facade_glass()
    gen_facade_residential()
    gen_facade_industrial()
    gen_facade_commercial()
    gen_billboards()
    print(f"All textures written to {OUT_DIR}")
