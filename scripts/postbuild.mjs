// Dá uma versão nova à cache dos service workers em cada publicação (para os aparelhos receberem a actualização).
import { readFileSync, writeFileSync } from "node:fs";
const v = Date.now().toString(36);
for (const p of ["../docs/sw.js", "../docs/completo/sw.js"]) {
  const f = new URL(p, import.meta.url);
  writeFileSync(f, readFileSync(f, "utf8").replace("__VERSAO__", v));
}
writeFileSync(new URL("../docs/.nojekyll", import.meta.url), "");
console.log("sw.js versionado");
