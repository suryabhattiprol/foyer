# Foyer

Walk a building before your first day there.

Upload a building's floor plans and Foyer turns them into a place you can walk by ear: step and turn with the arrow keys, hear doors from the direction they are in, take the stairs or the lift, and ask for a route to any room. It is meant for blind students, and for anyone who needs to know a building before they are in it.

## What it does

- **Upload:** a PDF with one floor per page, or one picture per floor. Walls and doors are traced, and room names are read from the PDF's own lettering. Everything stays in the browser.
- **Fix:** paint walls and doors, rename rooms, place stairs, lifts and landmarks, undo.
- **Walk:** footsteps, bumps, door chimes placed left and right, spoken room names.
- **Get somewhere:** routes across floors, with an "avoid stairs" choice, spoken as directions or played for you.
- **See it:** one floor as a drawing, or the whole building stacked.
- **Share:** as a link or a `.foyer` file that holds the whole map.

The practice school and the sample PDF are invented.

## Limits

- Not yet tried by blind or autistic students.
- Room names are read from PDFs with real text. Pictures and scans get numbered rooms you rename.
- Tracing works best on clean plans with solid walls; busy drawings need cleanup.
- Two floors connect only where stairs or a lift have the same name on both.
- A map is for practice, not a safety guide.

## Run it

```
npm install
npm run dev     # http://localhost:5180
npm test
npm run build
python3 scripts/sample_pdf.py   # rebuilds the sample plan
```

TypeScript, Vite, Canvas, Web Audio, the Web Speech API and PDF.js. No server.

## About

Built during the Hack4Service AccessHack hackathon with AI coding help (Claude Code). Fonts: Schibsted Grotesk and Atkinson Hyperlegible Next (SIL OFL). PDF reading: PDF.js (Apache 2.0).
