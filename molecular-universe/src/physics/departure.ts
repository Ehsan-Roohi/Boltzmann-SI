/** Signed angle of the outgoing velocity projected onto the incidence plane.
 * Integrating the flux over the out-of-plane component gives cos(q)/2 per radian. */
export class Departure {
  readonly bins = new Uint32Array(18);
  readonly width = Math.PI / this.bins.length;
  count = 0;
  limit = 1000000;
  reset() {
    this.bins.fill(0);
    this.count = 0;
  }
  add(normal: number, tangent: number) {
    if (this.count >= this.limit) return;
    const i = Math.floor((Math.atan2(tangent, normal) + Math.PI / 2) / this.width);
    this.bins[Math.max(0, Math.min(this.bins.length - 1, i))]++;
    this.count++;
  }
  density() {
    return Float64Array.from(this.bins, (n) => n / (Math.max(1, this.count) * this.width));
  }
}
