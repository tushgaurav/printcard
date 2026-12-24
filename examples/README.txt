PrintCard examples

Open the project menu next to the PrintCard logo, choose Open project file
and select any .printcard.json file. Replace the sample details and export
your own copy. The preview images and print files in the sample ZIP show
the original examples.

01  Contour
Start with contour-contacts-test.stl. It has the same text size and
raised height as the full card. For the full design with one nozzle,
load contour.stl and use the manual change below.

For three colors, open the 3MF as one object. Assign dark stock, cream
lettering and orange accents to slots 1, 2 and 3. To assign colors by
hand, extract contour-parts.zip and import the STLs together.

02  Monogram
Engraved, single filament. The initials follow your name. Load the STL
in millimeters.

03  Grove
Two-color flush inlay. Use the 3MF with dark green in slot 1 and pale
cream in slot 2.

04  Signal
Raised, two colors. Use the STL for a manual change from blue to white.
Use the 3MF for a printer with automatic filament changes.

05  Contact
Raised vCard QR code. Use cream in slot 1, dark red in slot 2 and orange
in slot 3. The code updates with your details. Scan the flat PNG after
editing to check the contact, then test one printed copy before making
a batch.

All five cards are 85 × 55 mm. Place the smooth back on the bed. Select
your printer and filament profiles, confirm the slot assignments and
review the sliced letters and symbols before printing.

Manual color change for the raised STLs

Use one filament for the base and another for all raised details. With
0.20 mm first and regular layers and no raft, the 1.2 mm base ends after
layer 6. Add a pause before layer 7, the first artwork layer at Z 1.4 mm.
The STL contains geometry only. Add the pause in your slicer and verify
it in Preview. For different heights, use Print → Single-nozzle print.

These designs use Strengthen text with a 0.42 mm outer wall width.
Match that width to your slicer before exporting your own project.
If letters lose strokes, try Arachne walls. Print → Check sliced G-code
lets you review the actual paths and pause for one face-up raised STL
exported as plain G-code by OrcaSlicer.
