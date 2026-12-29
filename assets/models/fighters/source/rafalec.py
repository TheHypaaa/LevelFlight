"""Builds the single-seat Dassault Rafale C in Blender's Python module. Usage: python rafalec.py out.blend

It is the two-seater of rafale.py with another canopy, spine and cockpit, which follow side views in public photos of the real jet."""
import os
os.environ['RAFALE_SEATS'] = '1'
from rafale import *      # noqa: E402,F401,F403

if __name__ == '__main__':
    main()      # noqa: F405
