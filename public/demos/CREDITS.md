# Zetta demo credits

The five MP4s and poster frames in this folder are **real renders** produced by
Zetta's local FFmpeg engine (`src/server/local-processing/render/engine.ts`)
at 720×1280, 30 fps, 8 seconds, H.264/AAC.

They use silent stock footage from Pexels as raw input, a scripted manual
phrase sheet, and Zetta's deterministic procedural sound synthesizer. The
Pexels clips have no audio track; automatic speech transcription is exercised
separately with local Whisper and is not claimed for these demo files.

| Style | Render | Poster frame | Raw footage | Script highlights |
| --- | --- | --- | --- | --- |
| Billboard | `billboard.mp4` | `billboard.jpg` | [Pexels video 8136210](https://www.pexels.com/video/8136210/) | "Make every *word* feel louder…" |
| Eclipse | `eclipse.mp4` | `eclipse.jpg` | [Pexels video 8135220](https://www.pexels.com/video/8135220/) | "Strong opinions need *strong* type…" |
| Layercut | `layercut.mp4` | `layercut.jpg` | [Pexels video 7586502](https://www.pexels.com/video/7586502/) | "Three steps to a cleaner cut…" |
| Afterglow | `afterglow.mp4` | `afterglow.jpg` | [Pexels video 8135220](https://www.pexels.com/video/8135220/) | "I used to whisper my *ideas*…" |
| Gridlock | `gridlock.mp4` | `gridlock.jpg` | [Pexels video 8136210](https://www.pexels.com/video/8136210/) | "Stop overthinking the edit…" |

## Footage licence

Pexels videos are used under the [Pexels License](https://www.pexels.com/license/):
free to use, no attribution required. Credit is recorded here for provenance.
Footage was trimmed to 8-second raw clips before rendering.

## Fonts

The renderer uses locally bundled typefaces under the SIL Open Font License
1.1. Licence texts are in `public/fonts/`:

- Anton — `OFL-Anton.txt`
- Archivo Black — `OFL-ArchivoBlack.txt`
- Instrument Sans — `OFL-InstrumentSans.txt`
- Instrument Serif — `OFL-InstrumentSerif.txt`
- JetBrains Mono — `OFL-JetBrainsMono.txt`
