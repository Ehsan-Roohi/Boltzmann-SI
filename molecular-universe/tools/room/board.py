import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

W, H = 2560, 1229
S = 2
rng = np.random.default_rng(4)
im = Image.new('L', (W * S, H * S), 0)
d = ImageDraw.Draw(im)
F = lambda s: ImageFont.truetype('fonts/caveat.ttf', int(s * S))


def jitter(p, a=2.0):
    return p


def smooth(pts, n=160):
    pts = np.array(pts, float)
    t = np.linspace(0, 1, len(pts))
    tt = np.linspace(0, 1, n)
    from scipy.interpolate import CubicSpline

    return np.c_[CubicSpline(t, pts[:, 0])(tt), CubicSpline(t, pts[:, 1])(tt)]


def stroke(pts, w=7, closed=False, spl=True):
    p = smooth(pts) if spl and len(pts) > 2 else np.array(pts, float)
    p = p * S
    d.line([tuple(q) for q in p], fill=255, width=int(w * S), joint='curve')
    r = w * S / 2
    for q in p[::3]:
        d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=255)


def text(x, y, s, size, anchor='ls'):
    d.text((x * S, y * S), s, font=F(size), fill=255, anchor=anchor)
    return d.textlength(s, font=F(size)) / S


def partial(x, y, h, w=7):  # baseline y, height h ; returns advance
    k = h
    stroke(
        [
            (x + 0.18 * k, y - 0.86 * k),
            (x + 0.40 * k, y - 0.98 * k),
            (x + 0.58 * k, y - 0.74 * k),
            (x + 0.56 * k, y - 0.30 * k),
            (x + 0.34 * k, y - 0.01 * k),
            (x + 0.10 * k, y - 0.10 * k),
            (x + 0.08 * k, y - 0.36 * k),
            (x + 0.28 * k, y - 0.56 * k),
            (x + 0.54 * k, y - 0.42 * k),
        ],
        w,
    )
    return 0.66 * k


def nabla(x, y, h, w=7):
    k = h
    stroke([(x + 0.02 * k, y - 0.86 * k), (x + 0.40 * k, y + 0.02 * k)], w, spl=False)
    stroke([(x + 0.40 * k, y + 0.02 * k), (x + 0.78 * k, y - 0.90 * k)], w, spl=False)
    stroke([(x + 0.80 * k, y - 0.88 * k), (x + 0.0 * k, y - 0.84 * k)], w, spl=False)
    return 0.86 * k


def dot(x, y, r=8):
    d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=255)


def frac(x, y, s):  # df/ds
    partial(x + 18, y - 46, 96)
    text(x + 88, y - 46, 'f', 140)
    stroke([(x, y - 22), (x + 160, y - 26)], 7, spl=False)
    partial(x + 14, y + 98, 92)
    text(x + 84, y + 96, s, 130)
    return 178


def arrowhat(x, y, w=46):
    stroke([(x, y), (x + w, y - 2)], 5, spl=False)
    stroke([(x + w - 14, y - 12), (x + w + 2, y - 2), (x + w - 12, y + 11)], 5, spl=False)


x, y = 170, 330
x += frac(x, y, 't')
x += 26
x += text(x, y + 8, '+', 150) + 30
arrowhat(x + 6, y - 92)
x += text(x, y + 8, 'v', 160) + 16
dot(x, y - 34)
x += 22
x += nabla(x, y + 4, 104)
x += text(x - 6, y + 38, 'x', 92) + 8
x += text(x, y + 8, 'f', 160) + 34
x += text(x, y + 8, '+', 150) + 30
arrowhat(x + 8, y - 92)
x += text(x, y + 8, 'a', 160) + 16
dot(x, y - 34)
x += 22
x += nabla(x, y + 4, 104)
x += text(x - 6, y + 38, 'v', 92) + 8
x += text(x, y + 8, 'f', 160) + 44
x += text(x, y + 8, '=', 150) + 44
x += text(x, y + 8, 'Q', 168) + 6
x += text(x, y + 8, '( f, f )', 160)
stroke([(1310, 452), (1540, 466), (1775, 448)], 6)
stroke([(1330, 473), (1550, 485), (1755, 467)], 4)
# Maxwellian sketch
ox, oy = 210, 1040
stroke([(ox, oy - 430), (ox + 2, oy - 200), (ox, oy + 4)], 6)
stroke([(ox - 4, oy), (ox + 330, oy + 3), (ox + 690, oy - 2)], 6)
stroke([(ox - 14, oy - 404), (ox, oy - 434), (ox + 15, oy - 406)], 6)
stroke([(ox + 664, oy - 16), (ox + 694, oy - 2), (ox + 666, oy + 14)], 6)
c = np.linspace(0, 3.1, 60)
f = c**2 * np.exp(-(c**2))
f /= f.max()
stroke(np.c_[ox + c * 205, oy - f * 330][::4], 7)
f2 = (c / 1.45) ** 2 * np.exp(-((c / 1.45) ** 2))
f2 /= f2.max()
f2 *= 1 / 1.45
stroke(np.c_[ox + c * 205, oy - f2 * 330][::4], 5)
text(ox - 176, oy - 385, 'F(c)', 104)
text(ox + 655, oy + 84, 'c', 110)
text(ox + 262, oy - 318, 'cold', 78)
text(ox + 470, oy - 190, 'hot', 78)
# H theorem
x, y = 1130, 700
x0 = x
x += text(x, y, 'H =', 138) + 18
stroke(
    [
        (x + 54, y - 120),
        (x + 40, y - 142),
        (x + 22, y - 120),
        (x + 20, y - 40),
        (x + 14, y + 30),
        (x - 4, y + 48),
        (x - 16, y + 28),
    ],
    7,
)
x += 78
x += text(x, y, 'f ln f dv', 138)
x, y = 1130, 980
text(x + 6, y - 40, 'dH', 118)
stroke([(x - 4, y - 20), (x + 130, y - 24)], 7, spl=False)
text(x + 14, y + 84, 'dt', 118)
text(x + 170, y + 12, '< 0', 138)
stroke([(x + 176, y + 30), (x + 232, y + 28)], 6, spl=False)
# collision sketch
cx, cy = 1960, 850


def circ(x, y, r, w=6):
    t = np.linspace(0.2, 2 * np.pi + 0.35, 40)
    stroke(np.c_[x + r * np.cos(t) + rng.normal(0, 1.0, 40), y + r * np.sin(t) + rng.normal(0, 1.0, 40)], w)


def arr(a, b, w=6):
    a = np.array(a, float)
    b = np.array(b, float)
    stroke([a, b], w, spl=False)
    u = (b - a) / np.hypot(*(b - a))
    n = np.array([-u[1], u[0]])
    stroke([b - u * 30 + n * 16, b, b - u * 30 - n * 16], w, spl=False)


circ(cx, cy, 62)
circ(cx + 104, cy - 68, 62)
arr((cx - 260, cy + 30), (cx - 80, cy + 8))
arr((cx + 380, cy - 110), (cx + 190, cy - 84))
arr((cx - 18, cy + 76), (cx - 90, cy + 230))
arr((cx + 120, cy - 142), (cx + 190, cy - 280))
text(cx - 250, cy - 10, 'v', 100)
text(cx - 228, cy + 14, '1', 62)
text(cx + 330, cy - 140, 'v', 100)
text(cx + 354, cy - 116, '2', 62)
text(cx - 190, cy + 215, "v'", 100)
text(cx + 210, cy - 230, "v'", 100)
text(2130, 1130, 'Kn = ', 120)
# lambda / L
lx = 2330
stroke([(lx, 1048), (lx + 22, 1040), (lx + 52, 1130)], 7)
stroke([(lx + 30, 1082), (lx - 2, 1132)], 7)
stroke([(lx + 66, 1146), (lx + 110, 1040)], 6, spl=False)
text(lx + 116, 1130, 'L', 120)
m = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
# chalk character: paper-tooth noise, uneven pressure
n1 = rng.random((H, W)).astype(np.float32)
n1 = cv2.GaussianBlur(n1, (0, 0), 0.8)
n1 = (n1 - n1.min()) / (n1.max() - n1.min())
n2 = cv2.resize(rng.random((H // 24, W // 24)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
tooth = np.clip((n1 - 0.30) * 3.2, 0, 1)
chalk = m * (0.35 + 0.65 * tooth) * (0.72 + 0.35 * n2)
halo = cv2.GaussianBlur(m, (0, 0), 7) * 0.07
# slate with erased residue
base = np.array([0.052, 0.078, 0.070], np.float32)  # rgb linear-ish display values, dark green slate
sm = cv2.resize(rng.random((9, 18)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
sw = cv2.GaussianBlur(
    cv2.resize(rng.random((160, 14)).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR), (0, 0), 9
)
dust = 0.018 * sm + 0.030 * np.clip(sw - 0.35, 0, 1) + 0.010 * n1
img = (
    base[None, None, :]
    + dust[..., None] * np.array([1, 1.0, 0.98])
    + (chalk + halo)[..., None] * np.array([0.86, 0.86, 0.82])
)
img = np.clip(img, 0, 1)
out = (np.power(img, 1 / 2.2) * 255).astype(np.uint8) if False else (img * 255).astype(np.uint8)
# values are treated as sRGB-encoded display values
srgb = (np.clip(np.power(np.clip(img, 0, 1), 0.62), 0, 1) * 255).astype(np.uint8)
Image.fromarray(srgb).save('tex/board.png')
Image.fromarray(srgb).resize((1280, 614)).save('board_preview.png')
