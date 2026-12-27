// Dá uma versão nova à cache dos service workers em cada publicação (para os aparelhos receberem a actualização)
// e, se bloqueio/config.json tiver "bloqueado": true, publica o ecrã "Sistema indisponível" no lugar das duas versões.
import { readFileSync, writeFileSync } from "node:fs";
const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const gravar = (p, t) => writeFileSync(new URL(p, import.meta.url), t);
const v = Date.now().toString(36);
const { bloqueado, whatsapp } = JSON.parse(ler("../bloqueio/config.json"));
if (!/^\d*$/.test(whatsapp)) throw new Error("bloqueio/config.json: whatsapp só com algarismos e indicativo, ex.: 258840000000");

// Ao activar-se, recarrega as janelas já abertas para o bloqueio aparecer também nelas.
const recarregar = `
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim().then(() => self.clients.matchAll({ type: "window" })).then((j) => { j.forEach((c) => c.navigate(c.url).catch(() => {})); })); });
`;
for (const d of ["../docs/", "../docs/simples/"]) {
  gravar(d + "sw.js", ler(d + "sw.js").replace("__VERSAO__", v) + (bloqueado ? recarregar : ""));
  if (bloqueado) gravar(d + "index.html", ler("../bloqueio/index.html").replace("__WHATSAPP__", whatsapp));
}
gravar("../docs/.nojekyll", "");
console.log(bloqueado ? "sw.js versionado; sistema BLOQUEADO" : "sw.js versionado");
