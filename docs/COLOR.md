# Colour handling

## Where the colours come from
- **Mica plates** use three locked palettes (`src/lib/palettes.ts`): background, and one colour for text and frame.
- **Bronze plates** use free colours chosen in the editor.
- The hex values of the Mica palettes are screen estimates. A manager can adjust them for the unit's printer
  (**Xuất file > Trước khi in > Chỉnh màu chuẩn**, a dialog that is not part of the normal flow). The adjusted colours are
  stored in the browser of that computer (`paletteOverrides` in localStorage) and are used everywhere: preview, print view,
  PDF, ZIP, SVG, PNG and the colour test page. "Khôi phục" returns one palette, "Khôi phục màu mặc định" all three, to the built-in values.
  A colour that equals the built-in one is not stored.

## Colour test page
**Xuất file > Tải trang test màu** makes an A4 PDF with, for each palette: the hex and CMYK values, a plate drawn like the real
one (same inset and frame proportions), the background and the text/frame colour as plain squares, and frame strokes of
0.5, 1 and 2 mm. Print it at 100% in colour next to the unit's reference sample, adjust, print again. It uses the colour
system chosen on the Export screen (RGB or CMYK), so the workshop's printer can be tested too.

## RGB to CMYK (workshop PDF, "CMYK" option)
PDF colour operators are written in DeviceCMYK. There is no ICC profile and no printer-specific separation: the workshop's
RIP does the final colour management. The conversion is the plain one with full black generation, on values 0..1:

```
K = 1 - max(R, G, B)
C = (1 - R - K) / (1 - K)
M = (1 - G - K) / (1 - K)
Y = (1 - B - K) / (1 - K)        (black: C = M = Y = 0, K = 1)
```

Values this gives for the built-in palettes (percent):

| Colour | Hex | C | M | Y | K |
|---|---|---|---|---|---|
| Red (Chuẩn background) | `#E10F1A` | 0 | 93 | 88 | 12 |
| Yellow (text and frame) | `#FFE500` | 0 | 10 | 100 | 0 |
| Blue (Hội nghị xanh dương background) | `#14357A` | 84 | 57 | 0 | 52 |
| Green (Hội nghị xanh lá background) | `#1F5A32` | 66 | 0 | 44 | 65 |
| White (text and frame) | `#FFFFFF` | 0 | 0 | 0 | 0 |

Crop marks in a CMYK PDF are K 100 (not registration). The fold line is white (no ink). The red has K 12 because of
the plain formula; if the workshop wants a pure press red (for example C0 M95 Y90 K0) it should recolour in its software, or
the manager can pick the RGB value that converts to it with "Chỉnh màu chuẩn" and the test page (the CMYK values are printed on it).

## Formats and colour
| Format | Colour |
|---|---|
| PDF, ZIP of PDFs | RGB (DeviceRGB) or CMYK (DeviceCMYK), chosen on the Export screen |
| SVG | always RGB hex colours |
| PNG | always RGB (8 bit) |
| Browser print view ("In ngay") | whatever the printer driver does with RGB |
