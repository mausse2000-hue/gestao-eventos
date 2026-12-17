// Dá uma versão nova à cache do service worker em cada publicação (para os aparelhos receberem a actualização).
import { readFileSync, writeFileSync } from "node:fs";
const f = new URL("../docs/sw.js", import.meta.url);
writeFileSync(f, readFileSync(f, "utf8").replace("__VERSAO__", Date.now().toString(36)));
writeFileSync(new URL("../docs/.nojekyll", import.meta.url), "");
console.log("sw.js versionado");
