import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = "src/components/calcb64";
const parts = readdirSync(dir)
  .filter((name) => /^p\d+$/.test(name))
  .sort();
if (parts.length === 0) {
  throw new Error(`No calculator parts in ${dir}`);
}
const b64 = parts.map((name) => readFileSync(`${dir}/${name}`, "utf8")).join("");
writeFileSync("src/components/calculator.tsx", Buffer.from(b64, "base64"));
console.log(`Assembled calculator.tsx from ${parts.length} parts (${b64.length} base64 chars)`);
