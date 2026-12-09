"""Genera los íconos PNG de la app (bicicleta blanca sobre verde)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)
GREEN = (31, 111, 74, 255)
WHITE = (255, 255, 255, 255)


def bike(size, pad, rounded):
    s = 4  # supersampling
    W = size * s
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded:
        d.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 0.22), fill=GREEN)
    else:
        d.rectangle([0, 0, W, W], fill=GREEN)
    inner = W - 2 * pad * s
    o = pad * s
    def P(x, y):
        return (o + x * inner, o + y * inner)
    lw = int(inner * 0.055)
    r = 0.2
    rear, front = (0.24, 0.64), (0.76, 0.64)
    for cx, cy in (rear, front):
        x0, y0 = P(cx - r, cy - r); x1, y1 = P(cx + r, cy + r)
        d.ellipse([x0, y0, x1, y1], outline=WHITE, width=lw)
    crank, seat, head = (0.47, 0.64), (0.38, 0.36), (0.68, 0.36)
    for a, b in ((rear, crank), (crank, seat), (seat, rear), (seat, head), (head, crank), (head, front)):
        d.line([P(*a), P(*b)], fill=WHITE, width=lw)
    d.line([P(0.31, 0.30), P(0.45, 0.30)], fill=WHITE, width=lw)  # sillín
    d.line([P(0.64, 0.25), P(0.76, 0.25)], fill=WHITE, width=lw)  # manubrio
    d.line([P(0.68, 0.36), P(0.70, 0.25)], fill=WHITE, width=lw)
    for pt in (rear, front, crank, seat, head):
        x, y = P(*pt); rr = lw / 2
        d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=WHITE)
    return im.resize((size, size), Image.LANCZOS)


bike(192, 22, True).save(OUT / "icon-192.png")
bike(512, 60, True).save(OUT / "icon-512.png")
bike(512, 110, False).save(OUT / "icon-maskable-512.png")
bike(180, 20, False).save(OUT / "apple-touch-icon.png")
print("ok", sorted(p.name for p in OUT.iterdir()))
