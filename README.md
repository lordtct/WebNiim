# WebNiim

A web app for designing and printing labels on Niimbot printers. It is built with Vue 3 and TypeScript, and talks to the printer straight from the browser:

- **USB:** uses Web Serial (Chrome or Edge on a desktop).
- **Bluetooth:** uses Web Bluetooth (Chrome or Edge on Android, Windows, macOS and ChromeOS).

Status: an early test page. It prints a text label and shows the printer's status. The full editor is not built yet.

## Run

```
npm install
npm run dev     # http://localhost:5173
npm run build   # type-check + production build in dist/
```

Web Serial and Web Bluetooth only work on `localhost` or over HTTPS.

## Layout

- `src/niimbot/`: the printer protocol, ported from NiimPrintX.WinUI
  - `packet.ts`: frame encoding and parsing
  - `printer.ts`: commands, status and the print job
  - `serial.ts`, `ble.ts`: USB and Bluetooth connections
  - `models.ts`: printer models
- `src/render/`: text rendering, 1-bit rasterising, rotation and row packing for the print head
- `src/composables/usePrinter.ts`: connection state, auto-connect, polling and printing

## Troubleshooting

- **The printer accepts a label but status stays at 100 % and nothing prints:** the printer has gone to sleep. Press its power button and print again.
- **"Could not open the printer's USB port":** another program has the port open. Close NiimPrintX, Niimbot's app or any serial tool.
