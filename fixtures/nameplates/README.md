# Nameplate fixtures

`abb-kawerau-t13.jpg` is a downscaled, EXIF-stripped copy of a phone photo of an ABB rating plate on a tank wall (MMS asset tag 1002294 above the plate). The full photo is about 6144×8160.

`abb-kawerau-t13.expected.json` is the ground truth for that plate, read from the manufacturer rating-and-diagram drawing (ABB 617787, Kawerau T13, 220/110 kV). The drawing is not in this repo.

`example-15mva.jpg` is a synthetic plate with the same kind of figures the calculator asks for. It is not a photograph of real equipment.

The calculator inputs a plate can fill are name, phases, MVA, HV kV, LV kV, %Z, and the HV/LV line CTs as amps per 1 A secondary. Vector group, tap range, and auxiliary CTs are notes, not fields.
