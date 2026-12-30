SPARTA (27 Aug 2026), one core. Wedge of 10 degrees half angle, base 0.3048 m, half of the flow, argon with the variable hard
spheres of Lofthouse (omega 0.734, 3.595e-10 m at 1000 K), Mach 10: 2624 m/s, 200 K, diffuse wall at 500 K.
Cells at Kn 0.25 / 0.05 / 0.01: 10 / 5 / 2 mm in the stream, 2.5 / 1.25 / 0.5 mm at the wall, half of that at the tip.

Kn 0.25
  spa_serial -in in.wedge -var U 2624.0 -var Tw 500.0 -var seed 5150 -var n 1.699849e19 -var fnum 1.6e13 -var xlo -0.6 -var xhi 1.3 -var yhi 1.0 -var nx 190 -var ny 100 -var d2 0.08 -var e2 0.05 -var d3 0.025 -var e3 0.02 -var r4 0.03 -var dt 1e-6 -var trans 2500 -var samp 1000 -var total 6000 -var name wk25
Kn 0.05
  spa_serial -in in.wedge -var U 2624.0 -var Tw 500.0 -var seed 7331 -var n 8.500754e19 -var fnum 4e13 -var xlo -0.08 -var xhi 1.2 -var yhi 0.48 -var nx 256 -var ny 96 -var d2 0.06 -var e2 0.03 -var d3 0.015 -var e3 0.012 -var r4 0.02 -var dt 5e-7 -var trans 4000 -var samp 1000 -var total 8000 -var name wk05
Kn 0.01
  spa_serial -in in.wedge -var U 2624.0 -var Tw 500.0 -var seed 90127 -var n 4.250377e20 -var fnum 4.5e13 -var xlo -0.04 -var xhi 1.16 -var yhi 0.40 -var nx 600 -var ny 200 -var d2 0.05 -var e2 0.02 -var d3 0.010 -var e3 0.008 -var r4 0.008 -var dt 2.5e-7 -var trans 8000 -var samp 1000 -var total 6000 -var name wk01

Loads per metre of depth, both halves, with the standard error of the blocks. Tip: mean heat flux over the first third of a mean free path.
Kn     drag N/m          heat W/m          tip kW/m2
0.25   1.7005 +- 0.0009  1923.2 +- 1.0  1.845 +- 0.010
0.05   5.0683 +- 0.0022  5198.5 +- 2.5  9.262 +- 0.050
0.01   13.6262 +- 0.0053  11884.9 +- 3.7  47.124 +- 0.924
