"""Draws the pixel-globe icons: one SVG per view mode (public/icons/), plus the default favicon.ico and the
home-screen icon in Document colours. Run from the project root: python3 scripts/make-icons.py"""
import os, struct, zlib

# mode: (ground, globe dots, marked places)
MODES = {
    "paper": ("#FCFCFC", "#1E1E1E", "#C8321A"),
    "night": ("#050505", "#F2F2F2", "#EAFD57"),
    "blueprint": ("#3449B2", "#9AA6DC", "#FCFCFC"),
}
PLACES = {(4, 3), (8, 6), (3, 7)}
RADIUS = 18  # corner radius on the 100-unit canvas


def squares():
    """(x, y, side, is_place) for every pixel of the globe."""
    for y in range(11):
        for x in range(11):
            d = ((x - 5) ** 2 + (y - 5) ** 2) ** 0.5
            if d > 5.3:
                continue
            place = (x, y) in PLACES
            side = 9 if place else 5.6 if d > 4.4 else 3.6
            yield round(10 + x * 8 - side / 2, 2), round(10 + y * 8 - side / 2, 2), side, place


def svg(ground, dot, mark):
    path = lambda want: "".join(f"M{x} {y}h{s}v{s}h-{s}z" for x, y, s, p in squares() if p == want)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">\n'
        f'  <rect width="100" height="100" rx="{RADIUS}" fill="{ground}"/>\n'
        f'  <path fill="{dot}" d="{path(False)}"/>\n'
        f'  <path fill="{mark}" d="{path(True)}"/>\n'
        "</svg>\n"
    )


def png(size, ground, dot, mark, rounded=True, samples=4):
    rgb = lambda h: tuple(int(h[i : i + 2], 16) for i in (1, 3, 5))
    ground, dot, mark = rgb(ground), rgb(dot), rgb(mark)
    shapes = list(squares())

    def at(u, v):
        if rounded:
            cx, cy = min(max(u, RADIUS), 100 - RADIUS), min(max(v, RADIUS), 100 - RADIUS)
            if (u - cx) ** 2 + (v - cy) ** 2 > RADIUS**2:
                return (0, 0, 0, 0)
        for x, y, s, place in shapes:
            if x <= u < x + s and y <= v < y + s:
                return (*(mark if place else dot), 255)
        return (*ground, 255)

    raw = bytearray()
    for py in range(size):
        raw.append(0)
        for px in range(size):
            hits = [at((px + (i + 0.5) / samples) * 100 / size, (py + (j + 0.5) / samples) * 100 / size) for i in range(samples) for j in range(samples)]
            alpha = sum(h[3] for h in hits)
            raw += bytes([round(sum(h[c] * h[3] for h in hits) / alpha) if alpha else 0 for c in range(3)] + [round(alpha / len(hits))])
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


os.makedirs("public/icons", exist_ok=True)
for mode, colours in MODES.items():
    with open(f"public/icons/{mode}.svg", "w") as f:
        f.write(svg(*colours))

sizes = [16, 32, 48]
images = [png(s, *MODES["paper"]) for s in sizes]
offset = 6 + 16 * len(sizes)
ico = struct.pack("<HHH", 0, 1, len(sizes))
for size, data in zip(sizes, images):
    ico += struct.pack("<BBBBHHII", size, size, 0, 0, 1, 32, len(data), offset)
    offset += len(data)
with open("public/favicon.ico", "wb") as f:
    f.write(ico + b"".join(images))
with open("app/apple-icon.png", "wb") as f:  # square: phones round the corners themselves
    f.write(png(180, *MODES["paper"], rounded=False))
