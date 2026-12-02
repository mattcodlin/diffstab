import { mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";

const dir = "src/components/calcb64";
const source = readFileSync("src/components/calculator.tsx");
const b64 = Buffer.from(source).toString("base64");
const size = 1980;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
let index = 0;
for (let offset = 0; offset < b64.length; offset += size) {
  const name = `p${String(index).padStart(2, "0")}`;
  writeFileSync(`${dir}/${name}`, b64.slice(offset, offset + size));
  index += 1;
}
const names = readdirSync(dir).filter((name) => /^p\d+$/.test(name)).sort();
console.log(`Packed calculator.tsx into ${names.length} parts`);
