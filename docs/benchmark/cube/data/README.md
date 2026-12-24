# Data of our Perspective article on deterministic Boltzmann solutions (in preparation) that are not in the other folders of this site

* `cube/`: lid-driven cavity in a cube by RaySpec and by DSMC, with run times, and DSMC solutions of the square cavity;
* `tube/`: density on the wall of the laminar shock tube, with the runs of the lighter model;
* `algorithms/`: the small runs behind the figures of the algorithms;
* `sphere_m10_d10_hs.h5`: the field of the sphere at Mach 10, delta = 10, hard spheres.

Every folder has a README with the meaning and the units of its files. HDF5 files can be read with h5py, MATLAB or any other HDF5 reader. DSMC data are as sampled, without smoothing.
