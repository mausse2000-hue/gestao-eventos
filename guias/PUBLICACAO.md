# Instalação, publicação e actualização

O sistema é um site estático (um único `index.html` com a aplicação inteira) publicado gratuitamente pelo **GitHub Pages**. Não precisa de servidor, base de dados alugada nem domínio.

## Publicar (uma vez)
1. O repositório `gestao-eventos` tem de ser **público** (o GitHub Pages gratuito só publica repositórios públicos). Os **dados** da empresa não ficam no repositório: ficam nos aparelhos e no cofre privado (Gist). O repositório só tem o programa.
2. No GitHub: repositório › **Settings** › **Pages** › *Build and deployment* › Source: **Deploy from a branch** › Branch: **main**, pasta **/docs** › **Save**.
3. Ao fim de 1 a 2 minutos o sistema fica em `https://<utilizador>.github.io/gestao-eventos/`.

## Actualizar o programa
```bash
npm install
npm test
npm run build      # gera docs/ (index.html, sw.js com versão nova, ícones)
git add -A && git commit -m "Actualização" && git push
```
Os aparelhos instalados recebem a nova versão da próxima vez que abrirem o sistema com internet (o `sw.js` muda de versão em cada build).

## Bloquear e desbloquear o sistema
Em `bloqueio/config.json`, `"bloqueado": true` publica o ecrã **Sistema indisponível** nas duas versões; `false` volta a publicar o sistema. Em `whatsapp` fica o número que recebe os pedidos de permissão (só algarismos, com indicativo; vazio esconde o botão). Depois de alterar, `npm run build` e publicar.
- Os dados dos aparelhos não são tocados.
- Um aparelho sem internet continua a abrir a versão que tem guardada até se ligar.

## Instalar nos aparelhos
Ver o [Guia de utilização](GUIA_UTILIZACAO.md#instalar-no-telemóvel-e-no-portátil).

## Segurança
- Palavras-passe guardadas só como hash PBKDF2-SHA256 com sal; bloqueio de 15 minutos após 5 tentativas falhadas; obrigatoriedade de trocar palavras-passe temporárias.
- Permissões por perfil, editáveis pelo Administrador; auditoria de todas as operações importantes.
- Recebimentos e despesas não se apagam: anulam-se com motivo.
- Os dados ficam no aparelho; proteja os aparelhos com bloqueio de ecrã. A chave GitHub da sincronização só tem acesso a Gists e fica guardada no aparelho; se um aparelho se perder, apague a chave em github.com › Settings › Developer settings › Tokens e crie outra.
- Cópias de segurança: descarregue regularmente em **Sincronizar e cópias**.

## Limites desta versão (sem servidor)
- Se dois aparelhos sem internet reservarem o mesmo material para a mesma data, só se percebe quando sincronizarem: o sistema mostra o alerta **Sobre-reserva** para resolver. Com internet e sincronização ligada, os aparelhos actualizam-se a cada alteração (alguns segundos).
- As fotografias de entregas e devoluções ficam no aparelho onde foram tiradas.
- Uma pessoa com acesso técnico ao aparelho desbloqueado consegue ver os dados guardados nele.

Se a empresa crescer e precisar de vários funcionários a trabalhar ao mesmo tempo com regras garantidas no servidor, existe também a versão com servidor (Next.js + PostgreSQL) entregue anteriormente.
