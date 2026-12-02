# DiffStab

Differential stability test calculator for HV transformers.

Currents, CT secondaries and generator size for 1-phase, 2-phase and 3-phase units. A 1-phase or 2-phase transformer is fed from one or two phases of a 3-phase generator.

Hosted at https://mattcodlin.github.io/diffstab/

## Nameplate photo

The page can read a rating-plate photo (or a PDF drawing, rendered to an image) and offer values for the fields the stability calculation actually uses: name, phases, MVA, HV kV, LV kV, %Z, and the HV/LV line CTs. Vector group, tap steps, and winding-temperature CTs are notes, not inputs.

Nothing is written into the calculator until you apply the checked values. Applied fields are marked "from plate" until you edit them. Click a highlight or a field to see the pair. Crop and zoom are there because engraved plates are small in a phone photo; a glare-reduced copy can be sent with the original, and the highlights stay on the photo.

The site is static GitHub Pages, so there is no server to hold a key. The default provider is Google Gemini, which the browser can call directly. The key stays in localStorage and the photo is sent only to the endpoint you set. OpenAI's API usually needs a proxy base URL. Model id and base URL are editable in the panel; the defaults live in `src/lib/nameplate/providers.ts`.

Word positions from Tesseract (in the browser) tighten a highlight when they agree with the model. If OCR cannot see through glare, the model's own box is used. A blurry or incomplete read leaves the form as it was.
