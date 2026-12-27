import numpy as np, cv2

rng = np.random.default_rng(7)
W, H = 1500, 900
y = np.linspace(0, 1, H)[:, None]
top = np.array([0.62, 0.79, 1.0])
hor = np.array([1.0, 0.965, 0.90])
img = (top * (1 - y[..., None]) ** 1.3 + hor * (1 - (1 - y[..., None]) ** 1.3)) * np.ones((H, W, 1))
img = img.astype(np.float32)


def discs(n, y0, y1, r0, r1, cols, a0, a1):
    global img
    for _ in range(n):
        x = rng.uniform(-50, W + 50)
        yy = rng.uniform(y0, y1) * H
        r = rng.uniform(r0, r1)
        c = np.array(cols[rng.integers(len(cols))]) * rng.uniform(0.75, 1.2)
        a = rng.uniform(a0, a1)
        ov = img.copy()
        cv2.circle(ov, (int(x * 8), int(yy * 8)), int(r * 8), tuple(float(q) for q in c), -1, cv2.LINE_AA, 3)
        img = cv2.addWeighted(ov, a, img, 1 - a, 0)


# distant wooded hills, then nearer sunlit foliage, all far out of focus
xx = np.arange(W)
for k, (base, amp, col) in enumerate(
    [(0.60, 0.05, (0.66, 0.76, 0.80)), (0.67, 0.06, (0.50, 0.62, 0.55)), (0.75, 0.05, (0.36, 0.47, 0.30))]
):
    n = cv2.GaussianBlur(rng.normal(size=(1, W + 800)).astype(np.float32), (0, 0), 70)[0, 400 : 400 + W]
    n /= np.abs(n).max()
    h = (base + amp * n) * H
    m = (np.arange(H)[:, None] > h[None, :]).astype(np.float32)
    m = cv2.GaussianBlur(m, (0, 0), 10 + 6 * k)
    img = img * (1 - m[..., None]) + np.array(col, np.float32) * m[..., None]
discs(
    420,
    0.70,
    1.02,
    16,
    44,
    [(0.30, 0.42, 0.18), (0.42, 0.52, 0.20), (0.62, 0.60, 0.26), (0.22, 0.33, 0.17), (0.70, 0.52, 0.22)],
    0.10,
    0.35,
)
(
    discs(170, 0.05, 0.55, 18, 40, [(0.34, 0.46, 0.20), (0.50, 0.58, 0.26), (0.72, 0.66, 0.34)], 0.05, 0.16)
    if False
    else None
)
# a tree on the right
for _ in range(260):
    a = rng.uniform(0, 2 * np.pi)
    q = rng.uniform(0, 1) ** 0.6
    x = W * 0.83 + q * 210 * np.cos(a)
    yy = H * 0.44 + q * 230 * np.sin(a)
    c = np.array(
        [(0.36, 0.50, 0.19), (0.52, 0.60, 0.24), (0.70, 0.64, 0.30), (0.26, 0.38, 0.16)][rng.integers(4)]
    ) * rng.uniform(0.8, 1.2)
    ov = img.copy()
    cv2.circle(ov, (int(x), int(yy)), int(rng.uniform(16, 38)), tuple(float(v) for v in c), -1, cv2.LINE_AA)
    al = rng.uniform(0.10, 0.34)
    img = cv2.addWeighted(ov, al, img, 1 - al, 0)
img = cv2.GaussianBlur(img, (0, 0), 5)
img = np.clip(img, 0, 1)
cv2.imwrite('tex/backdrop.png', (img[..., ::-1] * 255).astype(np.uint8))
