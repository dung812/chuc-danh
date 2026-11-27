# Design reference

`Main.dc.html`, `Import.dc.html`, `Export.dc.html` are the exported source of the approved design (a design-canvas
format, not runnable on its own). They are kept only as the source of truth for wording, numbers and behaviour
(look at the `renderVals()` logic). They load Google Fonts in the mock; the real app must not.
