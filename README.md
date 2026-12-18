# WebNiim

**Open it:** https://lordtct.github.io/WebNiim/ (Chrome or Edge). Every push to `main` deploys there automatically.

WebNiim is a label designer for Niimbot printers that runs in your browser. It is written in Vue 3 and TypeScript.

It connects to the printer directly from the browser:

- **USB:** uses Web Serial. Works in Chrome or Edge on Windows, macOS, Linux and ChromeOS.
- **Bluetooth:** uses Web Bluetooth. Works in Chrome or Edge on Android, Windows, macOS and ChromeOS.

It can be installed as an app (PWA) and works offline after the first visit.

## Features

- **Editor:** text, barcodes, QR and DataMatrix codes, images and shapes.
  - Move and resize items with mouse or touch.
  - Items snap to the label's edges, centre and printable area, and to each other, with guide lines. Hold Alt to turn snapping off.
  - Pinch or Ctrl+scroll to zoom.
  - Arrow keys nudge the selection by one dot (Shift: 1 mm).
  - Undo/redo, copy/paste (including pasting images and text from the clipboard), layers and locking.
  - Drop an image or a `.nlbl` file onto the window to add or open it.
- **Text:** shrinks or grows to fit its box, or uses a fixed point size with word wrap. Bold, italic, underline, white on black, alignment. The bundled fonts (Roboto, Roboto Condensed, Oswald, Roboto Slab, Roboto Mono, Bebas Neue) look identical on every device. System and installed fonts can be used too.
- **Barcodes:** Code 128, Code 39, EAN-13, EAN-8, UPC-A and ITF, with check-digit validation. QR codes (with an error-correction level) and DataMatrix. Every bar and module is a whole number of printer dots, so codes print sharply.
- **Images:** converted to black and white with Atkinson or Floyd–Steinberg dithering, or a simple threshold. Brightness cut-off and invert settings.
- **Print preview:** shows the exact dots the print head will print. The strips the head can't reach are hatched.
- **Variables:**
  - `{date}`, `{time}` and `{datetime}`, with optional .NET-style formats such as `{date:dd.MM.yyyy}`.
  - `{counter:000}`, which carries on numbering across print runs.
  - Batch columns from pasted CSV/TSV text or a loaded file, such as `{Name}` or `{1}`.
- **Printing:** copies, darkness and printing upside down. Batch jobs print one label per row. Every label is rendered first, so a bad row stops the job before any label is wasted. You get a warning when the roll may run out, and can stop a job part-way.
- **Printer status:** model, firmware, battery and the labels left on the roll (from its RFID tag). WebNiim remembers which label size you used with each roll.
- **Files:**
  - "My labels" keeps your labels in this browser, with thumbnails.
  - `.nlbl` files use the same format as NiimPrintX for Windows. On desktop Chrome, Save writes back to the same file.
  - PNG export.
  - Your work is saved automatically, so reloading the page loses nothing.

## Run

```
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check + production build in dist/ (static files, host anywhere)
npm run preview   # serve dist/ on http://localhost:4173
```

Web Serial and Web Bluetooth only work on `localhost` or over HTTPS.

## Layout

- `src/niimbot/`: the printer protocol, ported from NiimPrintX.WinUI.
  - `packet.ts`, `printer.ts`: frames, commands, status and the print job.
  - `serial.ts`, `ble.ts`: USB and Bluetooth connections.
  - `models.ts`: printer models and label sizes.
- `src/model/`: the label document and its JSON format (compatible with `.nlbl`).
- `src/render/`:
  - `renderer.ts`: Canvas 2D drawing, shared by the editor and the printer.
  - `codes.ts`: bwip-js barcode encoding.
  - `images.ts`: dithering.
  - `variables.ts`: placeholders and batch data.
  - `raster.ts`: 1-bit conversion, rotation and row packing.
- `src/editor/`:
  - `store.ts`: document, selection, undo history and autosave.
  - `actions.ts`: commands for the toolbar and keyboard.
  - `printing.ts`: turning a document into print jobs.
  - `library.ts`: My labels.
  - `files.ts`: opening and saving files.
- `src/components/`: the UI.

## Troubleshooting

- **The printer accepts a label but nothing prints:** the printer has gone to sleep. Press its power button and print again.
- **"Could not open the printer's USB port":** another program has the port open. Close NiimPrintX, Niimbot's app or any serial tool.
