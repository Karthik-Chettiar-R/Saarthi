# Saarthi pitch deck

`saarthi-pitch-deck.html` is the source; the PDF is generated from it (so edits are cheap).

- 9 slides, 1280 × 720 px each, one slide per PDF page.
- Print CSS is already set up (`@page { size: 1280px 720px; margin: 0 }`), so the PDF has no
  margins and no headers/footers.

## Build the PDF (Windows, PowerShell)

This finds Edge or Chrome wherever it is installed, then prints the deck:

```powershell
$browser = @(
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $browser) { "No Edge or Chrome found - use the manual print step below" } else {
  "Using $browser"
  $html = "file:///C:/Users/KarthikDaGoat/Desktop/project/deck/saarthi-pitch-deck.html"
  $pdf  = "C:\Users\KarthikDaGoat\Desktop\project\deck\saarthi-pitch-deck.pdf"
  & $browser --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf="$pdf" $html
  "Wrote $pdf"
}
```

If `--headless=new` is rejected (browser older than ~2023), drop `=new` and use plain `--headless`.
Older builds use `--print-to-pdf-no-header` instead of `--no-pdf-header-footer`.

Check the result: `Get-Item .\deck\saarthi-pitch-deck.pdf | Select Name, Length` — it should be a
few hundred KB and 9 pages.

## Or print it by hand

Open `saarthi-pitch-deck.html` in a browser → `Ctrl+P` → Destination: *Save as PDF* → Layout:
*Landscape*, Margins: *None* → Save.

## Editing

- Numbers marked with a dashed underline (`.tbc`) are placeholders — fill them in from your own
  research before presenting.
- The bar chart on slide 2 is a **design target**, not a measurement; it says so in the subtitle.
- Palette: brand green `#0f5c4d` (the app's theme colour), de-emphasis gray for the context bar,
  direct value labels, no legend (single measure). Status red `#dc3c3d` is only used on slide 3.
