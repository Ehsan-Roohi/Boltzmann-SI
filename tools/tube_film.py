"""Film of the viscous shock tube, Re = 50 (docs/benchmark/shock-tube/tube-film.mp4).

Usage: python tools/tube_film.py <frames.npy> <piece.mkv> [first last]      frames.npy from tube_film_frames.py: 601 times, 350 x 175 cells, (rho, u, v, T)
       python tools/tube_film.py join <tube-film.mp4> <piece.mkv> ...
Left: the whole tube, temperature in the upper half and density in the lower half (the solution is symmetric about y = L/2).
Right: the lower corner with the paths of the gas.  The dots on the time line are the stored solutions of the full Boltzmann equation.
"""
import os
import subprocess
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import LinearSegmentedColormap
from PIL import Image, ImageDraw, ImageFont
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import map_coordinates, maximum_filter, minimum_filter

W, H, FPS, NF = 1920, 1080, 24, 600                     # frame, frames per second, frames for t = 0..1
START, END = 4 * FPS, 4 * FPS                           # frames for which the first and the last picture stand still
MAP = (104, 88, 900, 900)                               # left, top, width, height in pixels: whole tube
ZOOM = (1130, 474, 729, 270)                            # lower corner
WIN = (0.46, 1.0, 0.2)                                  # x0, x1, y1 of the corner
RHO, TEM = (0.0, 120.0), (0.45, 3.0)
STORED = (0.0, 0.1106, 0.175, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0)
CM = LinearSegmentedColormap.from_list("t", plt.get_cmap("turbo")(np.linspace(0, 1, 256)), N=2048)
LUT = (CM(np.arange(2048))[:, :3] * 255).astype(np.float32)
plt.rcParams.update({"font.family": "STIXGeneral", "mathtext.fontset": "stix", "axes.linewidth": 1.3, "xtick.direction": "in", "ytick.direction": "in", "xtick.top": True, "ytick.right": True,
                     "xtick.major.size": 8, "ytick.major.size": 8, "xtick.major.width": 1.2, "ytick.major.width": 1.2})
TTF = os.path.join(matplotlib.get_data_path(), "fonts", "ttf")
INK, GREY = (25, 25, 28), (105, 108, 115)
TEXT = [(0.000, "A diaphragm in the middle separates dense gas (left)", "from thin gas (right). At t = 0 it is removed."),
        (0.030, "A shock runs into the thin gas and heats it.", "The dense gas expands behind it and cools."),
        (0.200, "The shock is reflected by the end wall and runs back", "into the oncoming gas."),
        (0.380, "The slow gas along the wall cannot pass the shock. It", "separates, and the foot of the shock splits into a \u03bb."),
        (0.620, "Behind the \u03bb, a large vortex turns clockwise", "and follows the shock."),
        (0.800, "A small vortex turns the other way in the corner.", "")]


def font(size, name="STIXGeneral"):
    return ImageFont.truetype(os.path.join(TTF, name + ".ttf"), size)


def smooth(x, y, f, X, Y):
    """Cubic interpolation of cell values to the pixels, kept between the neighbouring cell values (no ringing at a shock)."""
    f = np.pad(f, 1, mode="edge")
    x, y = np.r_[0, x, 1], np.r_[0, y, 0.5]
    lo, hi = minimum_filter(f, 3, mode="nearest"), maximum_filter(f, 3, mode="nearest")
    return np.clip(*[RectBivariateSpline(x, y, a, kx=k, ky=k)(X, Y) for a, k in ((f, 3), (lo, 1), (hi, 1))])


def paint(g, lim):
    """Colours of a field on the pixels (interpolated between the entries of the colour table)."""
    v = np.clip((g - lim[0]) / (lim[1] - lim[0]), 0, 1) * 2046.99
    i = v.astype(np.int32)
    return LUT[i] + (v - i)[..., None] * (LUT[i + 1] - LUT[i])


def overlay():
    """Everything that does not change: axes, colour bars, title."""
    fig = plt.figure(figsize=(W / 100, H / 100), dpi=100)
    fig.patch.set_alpha(0)

    def axes(box):
        l, t, w, h = box
        a = fig.add_axes([l / W, 1 - (t + h) / H, w / W, h / H])
        a.patch.set_alpha(0)
        a.tick_params(labelsize=23, pad=7)
        return a
    a = axes(MAP)
    a.set(xlim=(0, 1), ylim=(0, 1), xticks=np.arange(0, 1.01, 0.2), yticks=np.arange(0, 1.01, 0.2))
    a.set_xlabel("$x/L$", fontsize=28, labelpad=2)
    a.set_ylabel("$y/L$", fontsize=28, labelpad=4)
    a.axhline(0.5, color="w", lw=2.2)
    x0, x1, y1 = WIN
    a.plot([x0, x0, x1], [0, y1, y1], color="k", lw=1.3, ls=(0, (6, 4)))
    for q, n in ((0.75, "temperature"), (0.25, "density")):
        a.text(1.016, q, n, fontsize=26, ha="left", va="center", rotation=-90, rotation_mode="default")
    b = axes(ZOOM)
    b.set(xlim=WIN[:2], ylim=(0, WIN[2]), xticks=np.arange(0.5, 1.01, 0.1), yticks=(0, 0.1, 0.2))
    b.set_title("the lower corner: density and paths of the gas", fontsize=26, loc="left", pad=9)
    for k, (lim, tk, s) in enumerate(((TEM, np.arange(0.5, 3.1, 0.5), "temperature $T/T_0$"), (RHO, np.arange(0, 121, 20), r"density $\rho/\rho_0$"))):
        c = axes((ZOOM[0], 860 + 105 * k, ZOOM[2], 24))
        c.imshow(np.linspace(0, 1, 2048)[None], cmap=CM, aspect="auto", extent=(*lim, 0, 1), interpolation="bilinear")
        c.set(yticks=(), xticks=tk)
        c.tick_params(top=False, length=5, labelsize=22, pad=5)
        c.set_title(s, fontsize=25, loc="left", pad=6)
        if k == 0:                                      # next to the end wall the gas is above the scale between t = 0.215 and 0.505 (at most 3.6)
            c.add_patch(plt.Polygon([(1, 0), (1, 1), (1.022, 0.5)], transform=c.transAxes, clip_on=False, fc=CM(1.0), ec="k", lw=1.3))
    fig.text(ZOOM[0] / W, 1 - 92 / H, "Viscous shock tube, Re = 50", fontsize=39, va="baseline")
    fig.text(ZOOM[0] / W, 1 - 132 / H, "nitrogen, density ratio 100", fontsize=26, va="baseline", color="#6a6d74")
    fig.canvas.draw()
    o = np.asarray(fig.canvas.buffer_rgba()).astype(np.float32)
    plt.close(fig)
    return o[..., :3], o[..., 3:] / 255


class Paths:
    """Particles carried by the computed velocity; each leaves the path of its last moments behind."""

    def __init__(self, n=1150, tail=38, seed=3):
        self.r, self.n, self.tail = np.random.default_rng(seed), n, tail
        self.box = (WIN[0] - 0.14, 1.0, WIN[2] + 0.03)
        self.p = np.zeros((n, tail, 2))
        self.age, self.life = np.zeros(n), np.ones(n)
        self.new(np.arange(n))
        self.age = self.r.uniform(0, 1, n) * self.life

    def new(self, i):
        x0, x1, y1 = self.box
        self.p[i] = np.stack([self.r.uniform(x0, x1, i.size), self.r.uniform(0, y1, i.size)], -1)[:, None]
        self.age[i], self.life[i] = 0, self.r.uniform(70, 130, i.size)

    def step(self, u, v, dt, sub=2):
        """u, v on the cells; walls: zero velocity at x = 1 and y = 0."""
        n0, n1 = u.shape
        U, V = (np.pad(q, 1, mode="edge") for q in (u, v))
        U[:, 0], V[:, 0], U[-1], V[-1] = -U[:, 1], -V[:, 1], -U[-2], -V[-2]
        z = self.p[:, 0].copy()

        def vel(q):
            c = [q[:, 0] * n0 + 0.5, q[:, 1] * n1 / 0.5 + 0.5]
            return np.stack([map_coordinates(a, c, order=1, mode="nearest") for a in (U, V)], -1)
        for _ in range(sub):
            h = dt / sub
            z = z + h * vel(z + 0.5 * h * vel(z))
        z[:, 0], z[:, 1] = np.clip(z[:, 0], 0, 1 - 1e-4), np.clip(z[:, 1], 1e-4, 0.5)
        self.p = np.concatenate([z[:, None], self.p[:, :-1]], 1)
        self.age += 1
        self.new(np.nonzero((self.age > self.life) | (z[:, 0] < self.box[0]) | (z[:, 1] > self.box[2]))[0])

    def draw(self, S=3):
        """Darkness of the paths on the pixels of the corner, 0..1 (drawn three times larger, then averaged)."""
        l, t, w, h = ZOOM
        im = Image.new("L", (w * S, h * S), 0)
        d = ImageDraw.Draw(im)
        q = np.stack([(self.p[..., 0] - WIN[0]) / (WIN[1] - WIN[0]) * w * S, (1 - self.p[..., 1] / WIN[2]) * h * S], -1)
        fade = np.clip(np.minimum(self.age / 14, (self.life - self.age) / 14), 0, 1)
        m = self.tail - 1
        for k in range(m - 1, -1, -1):
            s = (255 * fade * (1 - k / m) ** 0.8).astype(int)
            for i in np.nonzero(s > 12)[0]:
                d.line((*q[i, k + 1], *q[i, k]), fill=int(s[i]), width=5)
        return np.asarray(im.resize((w, h), Image.BOX), np.float32) / 255


def sentence(t):
    """Text of the time t and its opacity (short fade at each change)."""
    k = max(i for i, s in enumerate(TEXT) if s[0] <= t + 1e-9)
    a = min(1, (t - TEXT[k][0]) / 0.008) if k else 1
    if k + 1 < len(TEXT):
        a = min(a, (TEXT[k + 1][0] - t) / 0.008)
    return TEXT[k][1:], max(a, 0)


def timeline(t, w=ZOOM[2], h=80, S=4):
    """Time line with a dot at every stored solution, and its key (drawn four times larger, then averaged)."""
    im = Image.new("RGB", (w * S, h * S), "white")
    d = ImageDraw.Draw(im)
    blue, pale = (40, 90, 160), (205, 208, 214)

    def bar(x0, x1, y, c):
        d.rounded_rectangle((x0 * S, (y - 2) * S, x1 * S, (y + 2) * S), 2 * S, fill=c)

    def dot(x, y, c, r=6):
        d.ellipse(((x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S), fill=c)
    x0, x1, y = 268, w - 8, 14
    bar(x0, x1, y, pale)
    bar(x0, x0 + t * (x1 - x0), y, blue)
    for s in STORED:
        dot(x0 + s * (x1 - x0), y, blue if s <= t + 1e-6 else pale)
    f, k, g = font(25 * S), "full Boltzmann solution", "kinetic model from dot to dot"
    dot(8, 64, blue)
    d.text((24 * S, 72 * S), k, font=f, fill=INK, anchor="ls")
    q = 24 + d.textlength(k, font=f) / S + 34
    bar(q, q + 34, 64, blue)
    d.text(((q + 44) * S, 72 * S), g, font=f, fill=INK, anchor="ls")
    return im.resize((w, h), Image.BOX)


def words(im, t):
    """Time, time line and sentence."""
    x = ZOOM[0]
    im.paste(timeline(t), (x, 185))
    d = ImageDraw.Draw(im)
    g = font(50)
    d.text((x, 214), "t", font=font(50, "STIXGeneralItalic"), fill=INK, anchor="ls")
    d.text((x + 24, 214), f"= {t:.2f} ", font=g, fill=INK, anchor="ls")
    d.text((x + 24 + d.textlength(f"= {t:.2f} ", font=g) + 4, 214), "L/c", font=font(36, "STIXGeneralItalic"), fill=GREY, anchor="ls")
    s, a = sentence(t)
    col = tuple(int(255 + a * (c - 255)) for c in INK)
    for k, q in enumerate(s):
        d.text((x, 324 + 40 * k), q, font=font(32), fill=col, anchor="ls")


class Film:
    def __init__(self):
        self.o, self.a = overlay()
        self.grain = np.random.default_rng(1).random((H, W, 1), np.float32)      # rounding with a fixed random threshold: no steps in slow colour changes
        n0, n1 = 350, 175
        self.x, self.y = (np.arange(n0) + 0.5) / n0, (np.arange(n1) + 0.5) * 0.5 / n1
        l, t, w, h = MAP
        self.X, self.Y = (np.arange(w) + 0.5) / w, (np.arange(h // 2) + 0.5) / h
        self.ZX = WIN[0] + (np.arange(ZOOM[2]) + 0.5) / ZOOM[2] * (WIN[1] - WIN[0])
        self.ZY = (np.arange(ZOOM[3]) + 0.5) / ZOOM[3] * WIN[2]

    def frame(self, t, rho, tem, dark):
        im = np.full((H, W, 3), 255, np.float32)
        l, u, w, h = MAP
        im[u + h // 2:u + h, l:l + w] = paint(smooth(self.x, self.y, rho, self.X, self.Y), RHO).transpose(1, 0, 2)[::-1]
        im[u:u + h // 2, l:l + w] = paint(smooth(self.x, self.y, tem, self.X, self.Y), TEM).transpose(1, 0, 2)
        l, u, w, h = ZOOM
        z = paint(smooth(self.x, self.y, rho, self.ZX, self.ZY), RHO).transpose(1, 0, 2)[::-1]
        g = np.clip((112 - z @ np.array([0.30, 0.59, 0.11], np.float32)) / 45, 0, 1)[..., None]      # black lines on bright colours, white ones on dark colours
        k = (0.78 - 0.13 * g) * dark[..., None]
        im[u:u + h, l:l + w] = z * (1 - k) + (15 + 240 * g) * k
        im = im * (1 - self.a) + self.o * self.a
        p = Image.fromarray(np.clip(im + self.grain, 0, 255).astype(np.uint8))
        words(p, t)
        return p


def draw(A, first, last, ff, out):
    """Draws the frames first..last (of the film, not of the data) and writes them as one piece of the film."""
    F, P = Film(), Paths()
    c = [ff, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264rgb", "-qp", "0", "-preset", "ultrafast", out]
    q = subprocess.Popen(c, stdin=subprocess.PIPE)
    for i in range(last + 1):
        m = min(max(i - START, 0), NF)
        if 0 < i - START <= NF:
            P.step(np.asarray(A[m][..., 1], float), np.asarray(A[m][..., 2], float), 1 / NF)
        if i >= first:
            im = F.frame(m / NF, np.asarray(A[m][..., 0], float), np.asarray(A[m][..., 3], float), P.draw())
            q.stdin.write(im.tobytes())
            if i == last:
                im.save(out + ".png")
    q.stdin.close()
    q.wait()


def join(ff, pieces, out):
    """Joins the pieces and writes the film for the web (H.264, 4:2:0, index at the front; no key frame while the last picture stands still)."""
    lst = out + ".txt"
    with open(lst, "w") as f:
        f.writelines(f"file '{os.path.abspath(p)}'\n" for p in pieces)
    subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709", "-c:v", "libx264", "-preset", "slow", "-crf", "14",
                    "-g", str(4 * FPS), "-force_key_frames", str((START + NF) / FPS), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-an", out], check=True)
    os.remove(lst)


if __name__ == "__main__":
    import imageio_ffmpeg
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    if sys.argv[1] == "join":
        join(ff, sys.argv[3:], sys.argv[2])
    else:
        data, out = sys.argv[1:3]
        n = START + NF + END + 1
        a, b = (int(q) for q in sys.argv[3:5]) if len(sys.argv) > 4 else (0, n - 1)
        draw(np.load(data, mmap_mode="r"), a, min(b, n - 1), ff, out)
