import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const worker = new URL("sw.js", root);
const releaseBlock =
  /\/\/ BEGIN GENERATED RELEASE\n[\s\S]*?\n\/\/ END GENERATED RELEASE/;
const normalize = (text) => text.replace(/\r\n/g, "\n");
const hash = (value) => createHash("sha256").update(value).digest("hex");

async function listFiles(directory, pattern) {
  const files = await readdir(fileURLToPath(new URL(directory, root)), {
    recursive: true,
  });
  return files
    .map((file) => directory + file.replaceAll("\\", "/"))
    .filter((file) => pattern.test(file));
}

const files = [
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  ...(await listFiles("assets/", /\.(?:png|jpg|jpeg|webp|ico|svg|woff2)$/i)),
];
for (const directory of ["core/", "data/", "features/", "ui/"])
  files.push(...(await listFiles(directory, /\.js$/)));

const assets = Object.fromEntries(
  await Promise.all(
    files.sort().map(async (file) => {
      const bytes = await readFile(new URL(file, root));
      const text = /\.(?:html|css|js|webmanifest|svg)$/i.test(file);
      return [
        file,
        {
          sha256: hash(text ? normalize(bytes.toString("utf8")) : bytes),
          text,
        },
      ];
    }),
  ),
);
const source = normalize(await readFile(worker, "utf8"));
if (!releaseBlock.test(source))
  throw new Error("Release markers missing in sw.js");

const manifest = JSON.stringify(assets, null, 2);
const release = hash(source.replace(releaseBlock, "") + manifest);
const block =
  "// BEGIN GENERATED RELEASE\n" +
  `const RELEASE =\n  "${release}";\n` +
  `// prettier-ignore\nconst ASSETS = ${manifest};\n` +
  "// END GENERATED RELEASE";
const updated = source.replace(releaseBlock, () => block);
if (source !== updated) await writeFile(worker, updated);
