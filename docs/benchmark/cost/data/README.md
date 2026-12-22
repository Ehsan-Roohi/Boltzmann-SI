# Cost records

Run times of the solutions discussed in the Perspective on deterministic Boltzmann solvers, from the job accounting and solver logs.

* `cost_records.csv`: sphere and Mach 10 cylinder, deterministic and DSMC runs. Times are wall-clock times.
  The processors and the accuracy differ between rows: the entries are a record, not a comparison of speed.
* `rayspec_acceleration.csv`: iteration histories of the RaySpec cavity solver without and with synthetic acceleration.
  `iteration_error_over_U`: rms over the cavity and over rho, ux, uy, T, sxy, qx, qy of the difference from the reference,
  divided by the lid speed U. Reference: the converged Anderson solution on the same grid; at delta = 100 the accelerated solution,
  because Anderson mixing alone had not converged after 500 iterations. It is an iteration error, not a discretisation error.
