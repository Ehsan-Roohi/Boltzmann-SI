/* Two-dimensional viscous shock tube (nitrogen, Re = 50) with a kinetic model: the model of Wu et al. (J. Fluid Mech. 763, 24-50, 2015) with Shakhov's relaxation in place of
   the elastic Boltzmann operator.  It is not the solver of the full Boltzmann equation.  In the film on benchmark/shock-tube/ it fills the time between two stored fields of
   the full Boltzmann solution; tube_film_frames.py puts its output and the stored fields together and tube_film.py draws the film.
   Same cells, walls and space and time scheme as that solution (characteristic integral, van Leer slopes, transverse terms), but for the distributions integrated over v_z:
   g0 = int G dv_z,  g2 = int v_z^2 G dv_z,  r0 = int R dv_z.
   Known weakness, shared with that solution: in the cells next to a wall the slope normal to the wall is zero, which makes the friction on the walls too high (see the page).

   gcc -O3 -march=native -ffast-math -fopenmp-simd tube2d_model.c -o tube2d -lm      (one thread; tested with gcc 13 on Linux)
   tube2d Nx Ny N L vrad cfl beta start.bin|none t_start out.bin nout times

   Nx Ny       cells of the lower half of the tube, 0 < x < 1 and 0 < y < 0.5; line of symmetry at y = 0.5, diffuse adiabatic walls on the other three sides
   N L vrad    N x N velocities on [-L, L]^2, of which those with |v| < vrad are kept (N at most 64)
   cfl         largest time step in units of dx/vmax; the program also keeps |vx| dt/dx + |vy| dt/dy below 0.98
   beta        the part beta (M - g)/tau of the collision term (M: local Maxwellian) is integrated implicitly along the paths of the molecules, the rest explicitly
   start.bin   moments at t_start, from which the distributions are set up in Grad's thirteen-moment form; none: gas at rest, density 120 for x < 0.5 and 1.2 for x > 0.5.
               12 doubles per cell, cell (i, j) at i*Ny + j:  rho u v Tt Tr sxx syy sxy qtx qty qrx qry, with qt = int c^2 c G and qr = int c R (each twice the heat flux)
   out.bin     for every time 5 floats per cell, in the same order:  rho u v Tt Tr
   nout times  number of times, then the times themselves (two or more) or the name of a file that contains them (a single time: only in a file)

   Printed are the mass (30.3) and the energy (75.75), which must not change, and the largest dt/tau so far, tau being the relaxation time.  With the numbers of the film it
   stays near 1.  If it is too large the explicit part becomes unstable: mass and energy drift, then the numbers are no longer finite.  On 70 x 35 cells the model ran to t = 1
   with cfl 0.2 (dt/tau 1.65) and failed before t = 0.2 with cfl 0.3 (2.8): lower cfl on coarse cells.

   Units: lengths in the tube length, time in (tube length)/c with c the speed of sound at the initial temperature T0, density in the rho0 of the Reynolds number, temperatures in T0.
   Velocities are in c in out.bin; L, vrad and everything in start.bin are in units of sqrt(2 R T0).
   The film: 350 175 22 7.2 6.8 0.75 1 (332 velocities, 0.5 GB, about 4200 steps for t = 0 to 1, 0.4 to 2 s each on one core of a laptop), started anew from every stored field;
   compiled on an ARM laptop with -mcpu=neoverse-v2 instead of -march=native, which changes the result by rounding only.
   The stored fields are not in this repository.  Without them the model can be run by itself:
   tube2d 350 175 22 7.2 6.8 0.75 1 none 0 out.bin 5 0.2 0.4 0.6 0.8 1.0
   tube2d 70 35 22 7.2 6.8 0.2 1 none 0 out.bin 5 0.2 0.4 0.6 0.8 1.0          (a first try on coarse cells, one to two minutes) */
#include <math.h>
#include <time.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef float real;
#define AL 64
#define PI 3.14159265358979323846
static int Nx, Ny, N, K, KP, *R0, *RL, *RN, *FLY;
static real *V1, *VX, *VY, *V2;
static double dv, W, dx, dy, Kn, om = 0.74, Z, dl = 1.0 / 1.33, w0, w1, beta;
#define CELL(A, i, j) ((A) + ((size_t)(i) * Ny + (j)) * 3 * KP)
static double now(void) { struct timespec s; clock_gettime(CLOCK_MONOTONIC, &s); return s.tv_sec + 1e-9 * s.tv_nsec; }
static void *mem(size_t n) { void *p; if (posix_memalign(&p, AL, n)) exit(9); return p; }

typedef struct { real n, ux, uy, Tt, Tr; } M5;

/* exp(-c^2/T)/(pi T) on the nodes, corrected so that its discrete mass, momentum and energy are exact (second order in the quadrature error) */
static inline void gauss(real ux, real uy, real T, real *restrict e)
{
    real ex[64], ey[64];
    const real iT = 1.0f / T;
    for (int i = 0; i < N; i++) { real a = V1[i] - ux, b = V1[i] - uy; ex[i] = expf(-a * a * iT); ey[i] = expf(-b * b * iT) * (real)(W / PI) * iT; }
    for (int r = 0; r < N; r++) {
        real *restrict p = e + R0[r]; const real *restrict q = ex + RL[r]; const real y = ey[r];
        for (int m = 0; m < RN[r]; m++) p[m] = y * q[m];
    }
    real a0 = 0, ax = 0, ay = 0, a2 = 0;
#pragma omp simd reduction(+ : a0, ax, ay, a2)
    for (int k = 0; k < K; k++) { real cx = VX[k] - ux, cy = VY[k] - uy; a0 += e[k]; ax += e[k] * cx; ay += e[k] * cy; a2 += e[k] * (cx * cx + cy * cy); }
    const real a = 1 - a0, bx = -2 * ax * iT, by = -2 * ay * iT, d = a0 - a2 * iT;
#pragma omp simd
    for (int k = 0; k < K; k++) { real cx = VX[k] - ux, cy = VY[k] - uy; e[k] *= 1 + a + bx * cx + by * cy + d * ((cx * cx + cy * cy) * iT - 1); }
}   /* e includes the weight W, so sums over nodes are integrals; distributions below also carry W */

static inline M5 mom5(const real *restrict g)
{
    const real *restrict g0 = g, *restrict g2 = g + KP, *restrict r0 = g + 2 * KP;
    real n = 0, mx = 0, my = 0, e = 0, er = 0;
#pragma omp simd reduction(+ : n, mx, my, e, er)
    for (int k = 0; k < K; k++) { n += g0[k]; mx += VX[k] * g0[k]; my += VY[k] * g0[k]; e += V2[k] * g0[k] + g2[k]; er += r0[k]; }
    M5 m; m.n = n; m.ux = mx / n; m.uy = my / n; m.Tt = (2.0f / 3.0f) * (e / n - m.ux * m.ux - m.uy * m.uy); m.Tr = er / n;
    return m;
}
static inline real tauf(real n, real Tt) { return (real)(2 * Kn / sqrt(PI)) * powf(Tt, (real)(om - 1)) / n; }

/* g <- (2 tP g + s G+)/(2 tP + s) with tP = tau/beta: implicit relaxation towards the local Maxwellian */
static inline void relax(real *restrict g, real s, real *restrict e)
{
    M5 m = mom5(g);
    const real tP = tauf(m.n, m.Tt) / (real)beta, a = 2 * tP / (2 * tP + s), b = s / (2 * tP + s) * m.n, h2 = 0.5f * m.Tt, hr = m.Tr;
    gauss(m.ux, m.uy, m.Tt, e);
    real *restrict g0 = g, *restrict g2 = g + KP, *restrict r0 = g + 2 * KP;
#pragma omp simd
    for (int k = 0; k < K; k++) { real p = b * e[k]; g0[k] = a * g0[k] + p; g2[k] = a * g2[k] + p * h2; r0[k] = a * r0[k] + p * hr; }
}

/* diffuse adiabatic wall at rest: replaces the incoming half (wn > 0) */
static void wall(real *restrict g, const real *restrict wn)
{
    real *restrict g0 = g, *restrict g2 = g + KP, *restrict r0 = g + 2 * KP;
    double Ph = 0, E = 0;
    for (int k = 0; k < K; k++) if (wn[k] < 0) { Ph -= wn[k] * g0[k]; E -= wn[k] * (V2[k] * g0[k] + g2[k] + r0[k]); }
    double T = E / (3 * Ph), pin = 0;
    for (int it = 0; it < 5; it++) {
        double p = 0, e = 0;
        for (int k = 0; k < K; k++) if (wn[k] > 0) { double M = exp(-V2[k] / T) * wn[k]; p += M; e += M * (V2[k] + 1.5 * T); }
        pin = p;
        if (it < 4) T *= (E / Ph) / (e / p);
    }
    const double c = Ph / pin;
    for (int k = 0; k < K; k++) if (wn[k] > 0) { double M = c * exp(-V2[k] / T); g0[k] = M; g2[k] = 0.5 * T * M; r0[k] = T * M; }
}

static inline real vl(real a, real b) { real p = a * b; return p > 0 ? 2 * p / (a + b) : 0; }
#define COL(A, i, j) ((A) + ((size_t)(i) * Ny + (j)) * 3 * KP)
static inline void flux(const real *restrict p, const real *restrict v, double f, real *restrict a, real *restrict b)
{
    const real c = f;
    for (int m = 0; m < 3; m++, p += KP) {
        if (a) { real *restrict q = a + m * KP;
#pragma omp simd
            for (int k = 0; k < K; k++) q[k] -= c * v[k] * p[k]; }
        if (b) { real *restrict q = b + m * KP;
#pragma omp simd
            for (int k = 0; k < K; k++) q[k] += c * v[k] * p[k]; }
    }
}

int main(int argc, char **argv)
{
    int q = 1;
    Nx = atoi(argv[q++]); Ny = atoi(argv[q++]); N = atoi(argv[q++]);
    double L = atof(argv[q++]), vrad = atof(argv[q++]), cfl = atof(argv[q++]); beta = atof(argv[q++]);
    const char *start = argv[q++]; double t = atof(argv[q++]); const char *out = argv[q++];
    int nout = atoi(argv[q++]); double *to = malloc(nout * sizeof *to);
    if (argc < q + 1) return 2;
    if (argc == q + 1) { FILE *f = fopen(argv[q], "r"); for (int i = 0; i < nout; i++) if (fscanf(f, "%lf", to + i) != 1) return 3; fclose(f); }
    else for (int i = 0; i < nout; i++) to[i] = atof(argv[q + i]);
    const double F = sqrt(2 / 1.4), hd = 1.0;
    Kn = sqrt(PI * 1.4 / 2) / 50.0;
    { /* parameters of the model, eqs (3.6), (2.12)-(2.14) of Wu et al. */
        double d = 2, Zd = 3.5; Z = (7 - 2 * om) * (5 - 2 * om) * PI * Zd / 96; double Zr = 4 * (d + 3) * Z / (3 * PI), a = (1 - 2 / (5 * dl)) * 4 / (PI * Zr);
        double A = 1 - 5 * d / 12 * a, B = 1 + 1.25 * a; w0 = 1 - 2 * Z * (1 / A - 1); w1 = 1 - Z * dl * (1 / B - 1) / (1 - dl);
    }
    dx = 1.0 / Nx; dy = 0.5 / Ny; dv = 2 * L / N; W = dv * dv;
    V1 = mem(64 * sizeof(real)); R0 = malloc(N * sizeof(int)); RL = malloc(N * sizeof(int)); RN = malloc(N * sizeof(int));
    for (int i = 0; i < N; i++) V1[i] = (i + 0.5 - 0.5 * N) * dv;
    K = 0;
    for (int r = 0; r < N; r++) { int lo = -1, n = 0; for (int i = 0; i < N; i++) if (V1[i] * V1[i] + V1[r] * V1[r] < vrad * vrad) { if (lo < 0) lo = i; n++; } R0[r] = K; RL[r] = lo < 0 ? 0 : lo; RN[r] = n; K += n; }
    KP = (K + 15) / 16 * 16;
    VX = mem(KP * sizeof(real)); VY = mem(KP * sizeof(real)); V2 = mem(KP * sizeof(real)); FLY = malloc(KP * sizeof(int));
    memset(VX, 0, KP * sizeof(real)); memset(VY, 0, KP * sizeof(real)); memset(V2, 0, KP * sizeof(real));
    double vmax = 0, vsum = 0;      /* vsum = max(|vx| + |vy|): where a slope is limited to zero the scheme is the donor-cell scheme, stable for (|vx| + |vy|) dt <= dx */
    for (int r = 0; r < N; r++) for (int m = 0; m < RN[r]; m++) { int k = R0[r] + m; VX[k] = V1[RL[r] + m]; VY[k] = V1[r]; V2[k] = VX[k] * VX[k] + VY[k] * VY[k]; FLY[k] = R0[N - 1 - r] + m; if (VX[k] > vmax) vmax = VX[k]; }
    for (int k = 0; k < K; k++) { double a = fabs(VX[k]) * dy / dx + fabs(VY[k]); if (a > vsum) vsum = a; }
    const double dtmax = fmin(cfl * dx / vmax, 0.98 * dy / vsum);
    real *nVX = mem(KP * sizeof(real)); for (int k = 0; k < KP; k++) nVX[k] = -VX[k];
    const size_t cs = 3 * (size_t)KP, tot = (size_t)Nx * Ny * cs * sizeof(real), col = (size_t)Ny * cs;
    real *G = mem(tot), *S = mem(tot);
    /* only a few columns of the intermediate fields are needed at a time */
    real *bA = mem(3 * col * sizeof(real)), *bD = mem(3 * col * sizeof(real)), *bX = mem(2 * col * sizeof(real)), *bY = mem(col * sizeof(real));
    memset(bA, 0, 3 * col * sizeof(real)); memset(bD, 0, 3 * col * sizeof(real)); memset(bX, 0, 2 * col * sizeof(real)); memset(bY, 0, col * sizeof(real));
    fprintf(stderr, "cells %dx%d nodes %d (dv %.3f, vmax %.2f) memory %.2f GB, dt <= %.3e (vmax dt/dx %.2f)\n", Nx, Ny, K, dv, vmax, 2 * tot / 1e9, dtmax, vmax * dtmax / dx);
    double *ini = NULL;
    if (strcmp(start, "none")) { ini = malloc((size_t)Nx * Ny * 12 * 8); FILE *f = fopen(start, "rb"); if (!f || fread(ini, 8, (size_t)Nx * Ny * 12, f) != (size_t)Nx * Ny * 12) return 4; fclose(f); }
    for (int i = 0; i < Nx; i++) {
        real *e = mem(KP * sizeof(real));
        for (int j = 0; j < Ny; j++) {
            real *g = CELL(G, i, j); memset(g, 0, cs * sizeof(real)); memset(CELL(S, i, j), 0, cs * sizeof(real));
            double a[12] = {(i + 0.5) * dx < 0.5 ? 120.0 : 1.2, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0};
            if (ini) memcpy(a, ini + ((size_t)i * Ny + j) * 12, sizeof a);
            const double n = a[0], ux = a[1], uy = a[2], T = a[3], Tr = a[4], sxx = a[5], syy = a[6], sxy = a[7], szz = -sxx - syy;
            gauss(ux, uy, T, e);
            for (int k = 0; k < K; k++) {
                double cx = VX[k] - ux, cy = VY[k] - uy, xi = (cx * cx + cy * cy) / T, s = 2 / (n * T * T) * (sxx * cx * cx + syy * cy * cy + 2 * sxy * cx * cy);
                double Q = 0.8 * (a[8] * cx + a[9] * cy) / (n * T * T), z = 2 / (n * T * T) * szz * T / 2;
                g[k] = n * e[k] * (1 + s + z + Q * (xi - 2)); g[KP + k] = n * e[k] * T / 2 * (1 + s + 3 * z + Q * (xi - 1));
                g[2 * KP + k] = hd * Tr * g[k] + e[k] * 2 * (a[10] * cx + a[11] * cy) / T;
            }
        }
        free(e);
    }
    FILE *fo = fopen(out, "wb");
    float *fr = malloc((size_t)Nx * Ny * 5 * sizeof(float));
    real *et = mem(KP * sizeof(real)), *er = mem(KP * sizeof(real)), *o = mem(cs * sizeof(real)), *fc = mem(cs * sizeof(real)), *SX = mem(KP * sizeof(real)), *SY = mem(KP * sizeof(real));
    memset(fc, 0, cs * sizeof(real));
    for (int k = 0; k < KP; k++) SX[k] = VX[k] > 0 ? 0.5f : -0.5f, SY[k] = VY[k] > 0 ? 0.5f : -0.5f;
    int first = 1, step = 0; double dtp = 0, wall0 = now(), rmax = 0;
    for (int io = 0; io < nout; io++) {
        const double span = (to[io] - t) * F; int ns = span > 1e-12 ? (int)ceil(span / dtmax - 1e-9) : 0; const double dt = ns ? span / ns : 0, h = 0.5 * dt;
        const real cxf = h / dx, cyf = h / dy;
        for (int is = 0; is < ns; is++, step++) {
            const real rat = first ? 0 : dt / dtp;
            double tmin = 1e9;
            for (int i = 0; i <= Nx + 1; i++) {      /* column i enters; i-1 gets its face values; the faces i-2|i-1 and the columns i-2 are finished */
                if (i < Nx) for (int j = 0; j < Ny; j++) {
                    const real *restrict g0 = CELL(G, i, j), *restrict g2 = g0 + KP, *restrict r0 = g0 + 2 * KP;
                    real *restrict s0 = CELL(S, i, j), *restrict a0 = COL(bA, i % 3, j), *restrict d0 = COL(bD, i % 3, j), *restrict o0 = o;
                    real n = 0, mx = 0, my = 0, e = 0, Er = 0, sxx = 0, syy = 0, sxy = 0, hx = 0, hy = 0, rx = 0, ry = 0;
#pragma omp simd reduction(+ : n, mx, my, e, Er, sxx, syy, sxy, hx, hy, rx, ry)
                    for (int k = 0; k < K; k++) {
                        const real x = VX[k] * g0[k], y = VY[k] * g0[k], q2 = V2[k] * g0[k] + g2[k];
                        n += g0[k]; mx += x; my += y; e += q2; Er += r0[k]; sxx += x * VX[k]; syy += y * VY[k]; sxy += x * VY[k]; hx += VX[k] * q2; hy += VY[k] * q2; rx += VX[k] * r0[k]; ry += VY[k] * r0[k];
                    }
                    const real ux = mx / n, uy = my / n, u2 = ux * ux + uy * uy, Tt = (2.0f / 3.0f) * (e / n - u2), Tr = Er / n, T = 0.6f * Tt + 0.4f * Tr;
                    const real qx = hx - ux * e - 2 * (ux * sxx + uy * sxy) + 2 * ux * n * u2, qy = hy - uy * e - 2 * (ux * sxy + uy * syy) + 2 * uy * n * u2, px = rx - ux * Er, py = ry - uy * Er;
                    const real tau = tauf(n, Tt), it = 1 / tau, iz = it / (real)Z, bt = (real)beta * it;
                    if (tau < tmin) tmin = tau;
                    gauss(ux, uy, Tt, et); gauss(ux, uy, T, er);
                    const real At = 4 / (15 * Tt * Tt * n), Ar = (real)w0 * 4 / (15 * T * T * n), Bt = 2 * (1 - (real)dl) / Tt, Br = 2 * (real)w1 * (1 - (real)dl) / T, iTt = 1 / Tt, iT = 1 / T;
                    real D0 = 0, Dx = 0, Dy = 0, DE = 0;
#pragma omp simd reduction(+ : D0, Dx, Dy, DE)
                    for (int k = 0; k < K; k++) {
                        const real cx = VX[k] - ux, cy = VY[k] - uy, c2 = cx * cx + cy * cy, qc = qx * cx + qy * cy, pc = px * cx + py * cy, xt = c2 * iTt, x = c2 * iT;
                        const real mt = n * et[k], mr = n * er[k], at = At * qc, ar = Ar * qc;
                        const real t0 = mt * (1 + at * (xt - 2)), t2 = mt * 0.5f * Tt * (1 + at * (xt - 1)), z0 = mr * (1 + ar * (x - 2)), z2 = mr * 0.5f * T * (1 + ar * (x - 1));
                        const real tr = Tr * t0 + et[k] * Bt * pc, zr = T * z0 + er[k] * Br * pc;
                        const real O0 = (t0 - g0[k]) * it + (z0 - t0) * iz, O2 = (t2 - g2[k]) * it + (z2 - t2) * iz, OR = (tr - r0[k]) * it + (zr - tr) * iz;
                        D0 += O0; Dx += cx * O0; Dy += cy * O0; DE += c2 * O0 + O2 + OR;
                        o0[k] = O0; o0[KP + k] = O2; o0[2 * KP + k] = OR;
                    }
                    const real bx = 2 * Dx * iTt, by = 2 * Dy * iTt, dE = DE * iTt - D0, hh = h, h4 = 0.5 * h, hx2 = 0.5 * h * h / dt * rat, dd = dt, d5 = 0.5 * dt, dx2 = 0.5 * dt * rat;
#pragma omp simd
                    for (int k = 0; k < K; k++) {
                        const real cx = VX[k] - ux, cy = VY[k] - uy, mt = n * et[k];
                        const real P0 = (mt - g0[k]) * bt, P2 = (mt * 0.5f * Tt - g2[k]) * bt, PR = (mt * Tr - r0[k]) * bt;
                        const real S0 = o0[k] - et[k] * (D0 + bx * cx + by * cy + dE * ((cx * cx + cy * cy) * iTt - 1)) - P0, S2 = o0[KP + k] - P2, SR = o0[2 * KP + k] - PR;
                        const real X0 = S0 - s0[k], X2 = S2 - s0[KP + k], XR = SR - s0[2 * KP + k];
                        s0[k] = S0; s0[KP + k] = S2; s0[2 * KP + k] = SR;
                        a0[k] = g0[k] + hh * S0 + h4 * P0 + hx2 * X0; a0[KP + k] = g2[k] + hh * S2 + h4 * P2 + hx2 * X2; a0[2 * KP + k] = r0[k] + hh * SR + h4 * PR + hx2 * XR;
                        d0[k] = g0[k] + d5 * P0 + dd * S0 + dx2 * X0; d0[KP + k] = g2[k] + d5 * P2 + dd * S2 + dx2 * X2; d0[2 * KP + k] = r0[k] + d5 * PR + dd * SR + dx2 * XR;
                    }
                }
                const int c1 = i - 1, c2 = i - 2;
                if (c1 >= 0 && c1 < Nx) {
                    for (int j = 0; j < Ny; j++) {
                        const real *restrict c = COL(bA, c1 % 3, j), *restrict l = COL(bA, (c1 > 0 ? c1 - 1 : 0) % 3, j), *restrict r = COL(bA, (c1 < Nx - 1 ? c1 + 1 : c1) % 3, j), *restrict b = COL(bA, c1 % 3, j > 0 ? j - 1 : 0), *restrict u = COL(bA, c1 % 3, j < Ny - 1 ? j + 1 : j);
                        real *restrict X = COL(bX, c1 % 2, j), *restrict Y = COL(bY, 0, j);
                        for (int m = 0; m < 3; m++, c += KP, l += KP, r += KP, b += KP, u += KP, X += KP, Y += KP) {
                            const real *restrict up = u;
                            if (j == Ny - 1) { for (int k = 0; k < K; k++) fc[k] = c[FLY[k]]; up = fc; }
#pragma omp simd
                            for (int k = 0; k < K; k++) {
                                const real sx = vl(c[k] - l[k], r[k] - c[k]), sy = vl(c[k] - b[k], up[k] - c[k]), cx = VX[k] * cxf, cy = VY[k] * cyf;
                                X[k] = c[k] + sx * (SX[k] - cx) - cy * sy; Y[k] = c[k] + sy * (SY[k] - cy) - cx * sx;
                            }
                        }
                    }
                    for (int j = 0; j <= Ny; j++) {      /* faces normal to y */
                        const real *restrict l = COL(bY, 0, j > 0 ? j - 1 : 0), *restrict r = j < Ny ? COL(bY, 0, j) : NULL;
                        for (int m = 0; m < 3; m++) { real *restrict p = fc + m * KP; const real *restrict a = l + m * KP;
                            if (r) { const real *restrict b = r + m * KP; for (int k = 0; k < K; k++) p[k] = VY[k] > 0 ? a[k] : b[k]; }
                            else for (int k = 0; k < K; k++) p[k] = VY[k] > 0 ? a[k] : a[FLY[k]]; }
                        if (j == 0) wall(fc, VY);
                        relax(fc, h, et);
                        if (j == 0) wall(fc, VY);
                        flux(fc, VY, dt / dy, j > 0 ? COL(bD, c1 % 3, j - 1) : NULL, j < Ny ? COL(bD, c1 % 3, j) : NULL);
                    }
                }
                if (c1 >= 0 && c1 <= Nx) for (int j = 0; j < Ny; j++) {      /* faces normal to x between c2 and c1 */
                    const real *restrict l = COL(bX, (c1 > 0 ? c2 : 0) % 2, j), *restrict r = COL(bX, (c1 < Nx ? c1 : c2) % 2, j);
                    for (int m = 0; m < 3; m++) { real *restrict p = fc + m * KP; const real *restrict a = l + m * KP, *restrict b = r + m * KP; for (int k = 0; k < K; k++) p[k] = VX[k] > 0 ? a[k] : b[k]; }
                    const real *wn = c1 == 0 ? VX : c1 == Nx ? nVX : NULL;
                    if (wn) wall(fc, wn);
                    relax(fc, h, et);
                    if (wn) wall(fc, wn);
                    flux(fc, VX, dt / dx, c1 > 0 ? COL(bD, c2 % 3, j) : NULL, c1 < Nx ? COL(bD, c1 % 3, j) : NULL);
                }
                if (c2 >= 0) for (int j = 0; j < Ny; j++) { real *restrict d = COL(bD, c2 % 3, j), *restrict g = CELL(G, c2, j); relax(d, dt, et); memcpy(g, d, cs * sizeof(real)); }
            }
            first = 0; dtp = dt; if (dt / tmin > rmax) rmax = dt / tmin;
        }
        t = to[io];
        double mass = 0, en = 0;
        for (int i = 0; i < Nx; i++) for (int j = 0; j < Ny; j++) {
            M5 m = mom5(CELL(G, i, j)); size_t c = ((size_t)i * Ny + j) * 5; fr[c] = m.n; fr[c + 1] = m.ux * F; fr[c + 2] = m.uy * F; fr[c + 3] = m.Tt; fr[c + 4] = m.Tr;
            mass += m.n; en += m.n * (1.5 * m.Tt + m.Tr + m.ux * m.ux + m.uy * m.uy);
        }
        fwrite(fr, sizeof(float), (size_t)Nx * Ny * 5, fo);
        { unsigned long long b; memcpy(&b, &en, 8); if (((b >> 52) & 2047) == 2047) { fprintf(stderr, "not finite at t %.5f, step %d\n", t, step); return 5; } }      /* bit test: -ffast-math removes isfinite */
        if (io % 20 == 0 || io == nout - 1) { fprintf(stderr, "t %.5f step %d dt/tau %.2f mass %.7f energy %.7f wall %.1f s\n", t, step, rmax, mass * dx * dy, en * dx * dy, now() - wall0); fflush(fo); }
    }
    fclose(fo);
    return 0;
}
