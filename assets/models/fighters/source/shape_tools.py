"""The smooth curve and small helpers from the F-22's shape file, without its shape."""
import importlib.util
import os
from hull import F22

_spec = importlib.util.spec_from_file_location('f22_shape', os.path.join(F22, 'shape.py'))
_m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_m)
Curve, lin, smoothstep = _m.Curve, _m.lin, _m.smoothstep
