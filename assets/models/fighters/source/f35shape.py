"""The F-35B's outer shape, in metres: x aft from the nose, y outboard, z up. Every section joins a chined body, a hump (canopy, then lift fan fairing, then spine), the wing root and the engine's barrel.

The numbers were fitted to outlines measured on a reference model of the F-35C, corrected to Lockheed Martin's public F-35B drawings where the two jets differ:
a broad hump over the lift fan, a shorter canopy, the smaller wing, no hook housing under the tail, and a shorter nozzle.
`relief`: the shape of the weapon bay doors on the belly. `bump`: the swelling ahead of each intake.
`width`, `mid`: the chine. `high`, `low`: body above and below it. `flat`, `keel`: half widths of the flat top and bottom. `round_*`: how round the corners are.
`hw`, `hz`, `ht`, `hf`, `hr`: the hump's half width at its foot, foot height, top height, flat half width, roundness.
`swell`, `full`, `under`, `ufull`: how the wing root thickens above and below. `bw`, `bz`, `bb`, `bf`: the engine's barrel under the tail."""
import math
import numpy as np
from hull import join
from shape_tools import Curve, lin


def smax(a, b, k):
    return -join(-a, -b, k)


def slab(y, up, w, to, h, r):
    """Half of a body above (or below) a level: half width w there, sloping in to half width `to` at height h, with a rounded shoulder of size r."""
    L = math.hypot(w - to, h)
    return smax((y - w) * h / L + up * (w - to) / L, up - h, max(.004, r * h))


def root_plate(x, y, z, p, edge, wing_z, wing_t):
    """Wing root out to `edge`: swells towards the body above and below."""
    s = np.clip((edge - y) / max(edge - .8, .1), 0, 1)
    u = np.clip((edge - y) / max(edge - 1.45, .1), 0, 1)
    up = wing_z + wing_t + np.minimum(p['swell'] * s ** p['full'], .20)
    lo = wing_z - wing_t - p['under'] * u ** p['ufull']
    return np.maximum(np.maximum(z - up, lo - z) * .92, y - edge)


def relief(x, y):
    at = np.array([float(k) for k in RELIEF] + [1.42, 9.])
    return pchip(at, np.array([float(c(x)) for c in RELIEF.values()] + [0., 0.]), y) if x > 5.3 else 0 * y


def pchip(xs, v, q):
    """Smooth curve through the knots that never overshoots them."""
    h, d = np.diff(xs), np.diff(v) / np.diff(xs)
    m = np.r_[0, [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])], 0]
    i = np.clip(np.searchsorted(xs, q) - 1, 0, len(h) - 1); t = (q - xs[i]) / h[i]
    return v[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + v[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)


def bump(x, y, z):
    """The smooth swelling on the body that takes the place of a splitter in front of each intake: upright side, then a slope in to the belly."""
    b = lin(x, [3.3, 3.7, 4.2, 4.5, 4.8, 5.2, 5.6, 6.02], [.60, .78, .912, .985, 1.015, 1.02, .985, .95])
    low = lin(x, [3.3, 4.2, 4.8, 5.4, 6.02], [.10, .0, -.03, -.10, -.20])
    return smax(smax(y - b, (y - b) * .70 - (z - low) * .71, .12), np.maximum(z - lin(x, [3.3, 4.5, 6.02], [.24, .36, .39]), -.50 - z), .06)


def section(x, y, z, p, rear):
    """Field of one station: negative inside, roughly in metres. p holds the numbers for this station."""
    y = np.abs(y)
    w, m = p['width'], p['mid']
    d = np.where(z > m, slab(y, z - m, w, min(p['flat'], w * .98), p['high'], p['round_t']), slab(y, m - z + (relief(x, y) if rear else 0), w, min(p['keel'], w * .98), p['low'], p['round_b']))
    d = smax(d, y - w, .004 + .02 * min(1, x / 2.4))
    if x > 1.6:
        up = z - p['hz']
        h = np.where(up > 0, slab(y, up, p['hw'], min(p['hf'], p['hw'] * .97), max(p['ht'] - p['hz'], .02), p['hr'] * 1.6), np.maximum((y - p['hw'] - 1.5 * up) / 1.8, -.35 - up))
        h = np.maximum(h, m - .02 - z)
        d = join(d, h, min(.05, .05 * (x - 1.6) / .5) if x < 4.5 else .07 if rear else lin(x, [4.5, 5.4, 6.0], [.07, .07, .004]))
    if not rear and 3.3 < x:
        d = join(d, bump(x, y, z), .09)
    if rear and x > 7:
        d = join(d, root_plate(x, y, z, p, edge(x), *root(x)), lin(x, [7, 7.6], [0, .10]))
    if rear and x > 10.2:
        up = p['bz'] - z
        d = join(d, np.where(up > 0, slab(y, up, p['bw'], min(p['bf'], p['bw'] * .95), max(p['bz'] - p['bb'], .02), .5), np.maximum((y - p['bw'] - 1.5 * up) / 1.8, -.3 - up)), .05)
    return d


def belly(x, y, z):
    """The wide belly behind the intakes reaching forward under the body, rising clear of it towards the front."""
    t = np.clip((x - 5.35) / .5, 0, 1); up = .16 * (1 - t * t * (3 - 2 * t))
    return np.maximum(section(x, y, z - up, {k: c(x) for k, c in REAR.items()}, True), np.maximum(np.abs(y) - SEAM(x), z + .56))


def SEAM(x):
    """Where the body's belly meets the intake trunk's."""
    return lin(x, [5.2, 5.6, 6.02], [.62, .78, .93])


def edge(x):
    """Outline from above, behind the intakes: the strake, the wing root, then the body beside the flaperon and the tailplane."""
    return lin(x, [7.0, 7.73, 7.99, 11.47, 11.5, 12.3, 12.7, 14], [1.714, 2.035, 2.42, 2.42, 1.80, 1.80, 1.74, 1.72])


def root(x):
    """Middle and half thickness of that outline's rim: a sharp strake, then the wing's own section."""
    return lin(x, [7, 7.99, 9.2, 10.6, 11.5, 12.3, 13.3], [.25, .25, .24, .21, .17, .17, .18]), lin(x, [7, 7.6, 7.99, 8.2, 8.6, 9.2, 10.0, 10.8, 11.5, 12.3, 13.3], [.012, .012, .014, .032, .058, .080, .088, .078, .058, .05, .05])


def table(text):
    head, *rows = [l.split() for l in text.strip().splitlines()]
    rows = [[float(v) for v in r] for r in rows]
    return {n: Curve(*((r[0], r[i]) for r in rows)) for i, n in enumerate(head) if i}


# ahead of the station where the intake trunks join the body, and from the intake lips aft
FRONT = table("""
   x    width     mid    high     low    flat    keel round_t round_b      hw      hz      ht      hf      hr
 0.00   0.006   0.020   0.005   0.005   0.000   0.000   0.500   0.500   0.400   0.300   0.500   0.100   0.300
 0.05   0.034   0.030   0.022   0.050   0.010   0.020   0.500   0.500   0.400   0.300   0.500   0.100   0.300
 0.15   0.083   0.043   0.046   0.125   0.021   0.052   0.500   0.520   0.400   0.300   0.500   0.100   0.300
 0.30   0.180   0.045   0.106   0.203   0.057   0.071   0.481   0.317   0.400   0.300   0.500   0.100   0.300
 0.60   0.318   0.048   0.221   0.338   0.170   0.129   0.583   0.309   0.400   0.300   0.500   0.100   0.300
 1.00   0.454   0.080   0.307   0.499   0.241   0.188   0.590   0.297   0.400   0.300   0.500   0.100   0.300
 1.40   0.518   0.119   0.368   0.620   0.293   0.230   0.726   0.300   0.300   0.090   0.450   0.200   0.400
 1.75   0.560   0.139   0.373   0.685   0.439   0.250   0.991   0.280   0.340   0.101   0.619   0.330   0.384
 2.10   0.605   0.167   0.371   0.750   0.497   0.278   1.000   0.295   0.428   0.084   0.834   0.369   0.424
 2.40   0.644   0.188   0.423   0.783   0.511   0.302   1.000   0.270   0.489   0.089   1.042   0.397   0.428
 2.70   0.681   0.208   0.482   0.817   0.521   0.332   1.000   0.278   0.513   0.100   1.240   0.415   0.400
 3.00   0.724   0.238   0.447   0.859   0.515   0.363   1.000   0.288   0.667   0.189   1.328   0.279   0.200
 3.30   0.760   0.268   0.460   0.900   0.539   0.405   0.997   0.316   0.719   0.216   1.358   0.263   0.151
 3.60   0.788   0.308   0.599   0.952   0.622   0.456   1.000   0.354   0.776   0.249   1.357   0.267   0.149
 3.90   0.842   0.343   0.800   0.999   0.647   0.474   0.717   0.338   0.800   0.261   1.354   0.337   0.183
 4.20   0.897   0.368   0.900   1.036   0.711   0.519   0.601   0.339   0.800   0.267   1.331   0.393   0.167
 4.50   0.950   0.388   0.900   1.074   0.707   0.548   0.499   0.350   0.800   0.300   1.265   0.553   0.100
 4.80   0.972   0.398   0.874   1.096   0.710   0.571   0.520   0.362   0.810   0.350   1.264   0.593   0.119
 5.20   0.972   0.398   0.853   1.116   0.708   0.600   0.535   0.355   0.820   0.420   1.249   0.600   0.143
 5.60   0.972   0.398   0.805   1.146   0.697   0.630   0.555   0.337   0.920   0.480   1.215   0.586   0.154
 6.02   0.972   0.398   0.816   1.200   0.635   0.644   0.590   0.394   0.992   0.541   1.216   0.566   0.235
""")
REAR = table("""
   x   width     mid    high     low    flat    keel round_t round_b      hw      hz      ht      hf      hr   swell    full   under   ufull      bw      bz      bb      bf
 4.60   1.634   0.155   0.285   0.775   0.827   1.287   0.200   0.070   0.850   0.500   1.100   0.300   0.300   0.350   1.200   0.000   0.500   0.650  -0.300  -0.850   0.300
 4.90   1.680   0.164   0.316   0.781   0.890   1.287   0.403   0.071   0.850   0.500   1.100   0.300   0.300   0.350   1.200   0.000   0.500   0.650  -0.300  -0.850   0.300
 5.30   1.689   0.158   0.337   0.916   1.135   1.290   0.751   0.118   0.979   0.612   1.257   0.583   0.192   0.350   1.200   0.000   0.500   0.650  -0.300  -0.850   0.300
 5.70   1.707   0.150   0.342   0.923   1.254   1.337   0.754   0.086   0.963   0.603   1.223   0.582   0.200   0.350   1.200   0.000   0.500   0.650  -0.300  -0.850   0.300
 6.02   1.716   0.150   0.337   0.967   1.278   1.344   0.588   0.100   0.992   0.541   1.216   0.566   0.235   0.589   1.038   0.000   0.500   0.650  -0.300  -0.850   0.300
 6.50   1.731   0.173   0.320   1.038   1.312   1.358   0.466   0.096   0.966   0.529   1.197   0.473   0.318   0.589   1.038   0.000   0.500   0.650  -0.300  -0.850   0.300
 7.00   1.714   0.252   0.256   1.161   1.357   1.415   0.392   0.242   0.926   0.514   1.174   0.281   0.264   0.589   1.038   0.000   0.500   0.650  -0.300  -0.850   0.300
 7.25   1.718   0.312   0.204   1.228   1.384   1.419   0.282   0.244   0.903   0.496   1.162   0.237   0.236   0.589   1.038   0.220   0.511   0.650  -0.300  -0.850   0.300
 7.50   1.722   0.350   0.166   1.273   1.400   1.417   0.172   0.238   0.887   0.478   1.150   0.217   0.220   0.589   1.038   0.350   0.450   0.650  -0.300  -0.850   0.300
 7.80   1.721   0.350   0.159   1.281   1.400   1.409   0.111   0.231   0.882   0.469   1.134   0.219   0.225   0.589   1.038   0.487   0.383   0.650  -0.300  -0.850   0.300
 8.20   1.719   0.350   0.153   1.293   1.400   1.394   0.073   0.221   0.878   0.462   1.116   0.227   0.239   0.589   1.038   0.689   0.872   0.650  -0.300  -0.850   0.300
 8.60   1.709   0.327   0.129   1.279   1.399   1.393   0.073   0.245   0.867   0.458   1.107   0.240   0.258   0.480   1.074   0.718   0.822   0.650  -0.300  -0.850   0.300
 9.00   1.700   0.304   0.110   1.262   1.399   1.399   0.073   0.280   0.856   0.454   1.100   0.255   0.278   0.317   1.109   0.733   0.785   0.650  -0.300  -0.850   0.300
 9.40   1.740   0.327   0.116   1.274   1.399   1.389   0.066   0.254   0.851   0.450   1.090   0.269   0.293   0.199   1.054   0.718   0.672   0.605  -0.392  -0.725   0.365
 9.80   1.780   0.350   0.123   1.273   1.400   1.393   0.059   0.268   0.846   0.447   1.079   0.283   0.308   0.133   1.000   0.668   0.684   0.560  -0.490  -0.600   0.450
10.20   1.759   0.350   0.115   1.235   1.400   1.432   0.059   0.323   0.829   0.455   1.065   0.300   0.331   0.127   1.000   0.650   0.682   0.611  -0.498  -0.767   0.488
10.50   1.735   0.350   0.106   1.160   1.400   1.427   0.059   0.180   0.817   0.461   1.053   0.313   0.343   0.126   1.000   0.633   0.658   0.682  -0.500  -0.876   0.500
11.10   1.702   0.350   0.088   1.054   1.400   1.451   0.059   0.220   0.806   0.458   1.030   0.333   0.349   0.126   1.000   0.555   0.602   0.900  -0.500  -0.875   0.469
11.60   1.790   0.327   0.068   0.922   1.400   1.423   0.059   0.152   0.840   0.404   1.019   0.340   0.314   0.126   1.000   0.506   0.300   0.804  -0.467  -0.853   0.439
12.10   1.821   0.311   0.057   0.800   1.400   1.420   0.059   0.143   0.818   0.402   0.995   0.348   0.322   0.144   1.090   0.404   0.300   0.725  -0.499  -0.799   0.401
12.70   1.747   0.283   0.052   0.676   1.400   1.420   0.059   0.296   0.826   0.349   0.886   0.319   0.317   0.088   1.221   0.295   0.641   0.605  -0.418  -0.699   0.381
13.25   1.711   0.258   0.051   0.580   1.400   1.423   0.059   0.398   0.709   0.312   0.729   0.309   0.399   0.034   1.243   0.000   0.642   0.580  -0.359  -0.593   0.376
""")
# how far the belly lies above (+) or below (-) a flat one, at these distances from the middle: the bulged weapon bay doors with grooves between them
RELIEF = table("""
   x    0.00    0.25    0.42    0.60    0.80    1.00    1.22
 4.60   0.000   0.000   0.000   0.000   0.000   0.000   0.000
 4.90   0.000   0.000   0.000   0.000   0.000   0.000   0.000
 5.30   0.000   0.000   0.000   0.000   0.000   0.000   0.000
 5.70   0.002   0.019   0.025   0.025  -0.002  -0.037  -0.029
 6.02  -0.002   0.034   0.038   0.037  -0.001  -0.057  -0.046
 6.50   0.005   0.038   0.040   0.037   0.007  -0.060  -0.049
 7.00   0.030   0.035   0.034   0.029   0.019  -0.053  -0.046
 7.25   0.056   0.032   0.026   0.015   0.030  -0.044  -0.042
 7.50   0.069   0.034   0.019  -0.002   0.034  -0.035  -0.036
 7.80   0.076   0.037   0.017  -0.019   0.030  -0.024  -0.028
 8.20   0.079   0.039   0.020  -0.034   0.019  -0.009  -0.019
 8.60   0.078   0.039   0.024  -0.045   0.006   0.007  -0.012
 9.00   0.070   0.035   0.024  -0.054  -0.004   0.021  -0.006
 9.40   0.055   0.027   0.014  -0.059  -0.006   0.033  -0.001
 9.80   0.037   0.017  -0.002  -0.056   0.001   0.037   0.003
10.20   0.018   0.007  -0.011  -0.039   0.004   0.031   0.006
10.50   0.005   0.001  -0.008  -0.016  -0.003   0.018   0.006
11.10   0.001   0.000  -0.002  -0.003  -0.012   0.008   0.005
11.60   0.000   0.000   0.000   0.000  -0.015   0.004   0.004
12.10   0.000   0.000   0.000   0.000  -0.013   0.002   0.004
12.70   0.000   0.000   0.000   0.000  -0.009   0.000   0.006
13.25   0.000   0.000   0.000   0.000  -0.003  -0.003   0.006
""")
