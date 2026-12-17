> **Versão principal: simples** (pasta `simples/`, guia em `guias/GUIA_SIMPLES.md`). A versão completa antiga está em `app/` e é publicada em `/completo/`.

# Gestão de Eventos

Sistema para uma empresa de aluguer de materiais para eventos (Moçambique, Meticais, sem IVA): stock e armazém, clientes, reservas com verificação de disponibilidade, contratos, entregas e devoluções parciais, ornamentação, brinquedos infantis, finanças, relatórios em PDF e Excel, utilizadores com perfis e auditoria.

**Abrir:** https://mausse2000-hue.github.io/gestao-eventos/

## Instalar no telemóvel e no portátil
Abra o endereço acima e instale:
- **Android (Chrome):** botão **Instalar** no aviso, ou menu ⋮ › **Instalar aplicação**.
- **iPhone/iPad (Safari):** **Partilhar** › **Adicionar ao ecrã principal**.
- **Portátil (Chrome ou Edge):** ícone de instalar na barra de endereço.

Depois de instalado funciona **sem internet**.

## Primeiro acesso
No primeiro aparelho, crie a conta do **Administrador** (o nome de utilizador e a palavra-passe são escolhidos por si; não existe palavra-passe padrão). Os outros funcionários são criados em **Utilizadores**: o sistema gera uma palavra-passe temporária, que a pessoa tem de mudar no primeiro acesso.

## Onde ficam os dados e como sincronizar
Os dados ficam guardados no próprio aparelho. Para usar o **mesmo sistema no telemóvel e no portátil**:
1. Crie uma chave GitHub (gratuita) com a permissão **gist**: https://github.com/settings/tokens/new?scopes=gist&description=Gestao%20de%20Eventos
2. No aparelho que já tem os dados: **Sincronizar e cópias** › cole a chave › **Ligar sincronização**.
3. No outro aparelho, no ecrã inicial: **Já uso o sistema noutro aparelho** › cole a mesma chave.

A partir daí cada aparelho envia e recebe as alterações sozinho quando tem internet (os dados ficam num cofre privado da sua conta GitHub). Sem internet continua a funcionar e sincroniza depois. Também pode passar os dados por ficheiro (WhatsApp, e-mail, pen).

Guarde regularmente uma **cópia de segurança** (Sincronizar e cópias › Descarregar cópia).

## Guias
- [Guia de utilização](guias/GUIA_UTILIZACAO.md)
- [Estrutura dos dados](guias/ESTRUTURA_DADOS.md)
- [Instalação, publicação e actualização](guias/PUBLICACAO.md)

## Para programadores
Código em `app/` (React + TypeScript + Tailwind, sem servidor). O site publicado é a pasta `docs/` (um único `index.html`).
```bash
npm install
npm test          # regras de negócio (stock, reservas, contratos, finanças, sincronização)
npm run dev       # desenvolvimento
npm run build     # gera docs/ para publicar
```
