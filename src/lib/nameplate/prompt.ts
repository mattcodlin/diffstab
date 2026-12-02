import { fieldListForPrompt } from "./fields.ts";

/** Instructions for the vision model. Layout is deliberately not assumed. */
export function nameplatePrompt(
  imageCount: number,
  size?: { width: number; height: number },
): string {
  const second =
    imageCount > 1
      ? "Image 2 is a glare-reduced copy of image 1 with the same framing. Read both. Boxes refer to image 1."
      : "There is one image.";
  const frame = size
    ? `Image 1 is ${size.width} pixels wide and ${size.height} pixels tall.`
    : "Image 1 is the photograph.";

  return `You read a power-transformer nameplate for a differential-stability calculator.
The plate may be engraved metal, stamped, tilted, or a clean drawing. ${second} ${frame}
Return JSON only. The fields array must contain exactly these 8 keys, in this order, even when a value is missing:
${fieldListForPrompt()}

Shape of each field: {"key":"ratingMva","value":"","rawText":"","note":"","confidence":0,"box":[left,top,right,bottom]}
value is the calculator figure described below, or "" if it is not visible. rawText is the printed characters. note is other ratings or tap values a person should see. confidence is 0 to 1.
box is the value glyphs only, in pixels of image 1: [left, top, right, bottom]. Use [] when you have no position. Do not box the row label.
Do not stop after the first field. Do not invent a value you cannot see. Mention glare only when it actually hides glyphs.

Rules:
- name: contract number, specification number, serial, or unit id printed on the plate. Not the manufacturer alone. Not a separate asset sticker (a black MMS tag above the plate is not the name).
- phases: 1, 2, or 3. A three-phase vector group such as YNa0 or YNd11 means 3. Empty if the phase count is not stated.
- ratingMva and percentZ share one base. When the impedance line names the MVA it is quoted at, ratingMva is that number, not a higher emergency or hot-spot rating. Put the other cooling ratings in the note. Divide a kVA figure by 1000.
- hvKv and lvKv: nominal rated voltages in kV, not the highest or lowest tap and not a tertiary. Divide a figure printed in volts by 1000.
- percentZ: HV-LV percent on that MVA base. When several tap positions are quoted and the nominal-voltage tap is not among them, use the middle quoted percent and list every position and percent in the note. Not a fraction below 1, not zero-sequence, not a tap step.
- hvCt and lvCt: line CTs only. value is the printed primary divided by the printed secondary. rawText must be the ratio as printed. Leave both empty when the only ratios are winding-temperature (WTI) or thermal CTs, and put those ratios in warnings. Do not copy ratios from these instructions.
- Vector group, taps, and frequency are not fields. Put them in notes when they explain a choice.`;
}
