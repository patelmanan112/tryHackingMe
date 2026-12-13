import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const compiledEntry = path.resolve(process.cwd(), "dist-server", "server", "index.js");

if (fs.existsSync(compiledEntry)) {
  await import(pathToFileURL(compiledEntry).href);
} else {
  const { register } = await import("tsx/esm/api");
  register();
  const tsEntry = path.resolve(process.cwd(), "server", "index.ts");
  await import(pathToFileURL(tsEntry).href);
}
