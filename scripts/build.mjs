import { cp, mkdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const output = new URL("dist/", root);
const files = [
  "index.html", "styles.css", "app.js", "district-data.js",
  "exhibition.css", "exhibition.js", "assets",
];

await mkdir(output, { recursive: true });
await Promise.all(files.map((file) =>
  cp(new URL(file, root), new URL(file, output), { recursive: true })
));
