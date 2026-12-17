# Estrutura dos dados

Os dados ficam no **IndexedDB** do aparelho (base de dados do navegador), num único documento com 20 colecções. Quando a sincronização está ligada, o mesmo documento é guardado num **Gist privado** da conta GitHub da empresa (ficheiro `gestao-eventos.json`). Valores em Meticais, sem IVA. Datas de calendário no formato AAAA-MM-DD (mostradas como DD/MM/AAAA).

Cada registo tem `id` (único, criado no aparelho), `_c` (quando foi criado) e `_u` (última alteração). Registos apagados ficam marcados em `_del`. É isto que permite juntar dados de vários aparelhos sem perder nada.

## Relações

```mermaid
erDiagram
  users ||--o{ audit : "autor"
  categories ||--o{ products : ""
  locations ||--o{ products : "localização"
  products ||--o{ movements : "histórico (define o stock)"
  products ||--o{ maintenance : ""
  suppliers ||--o{ purchases : ""
  suppliers ||--o{ expenses : ""
  clients ||--o{ reservations : ""
  reservations ||--o| contracts : "gera"
  reservations ||--o{ deliveries : ""
  reservations ||--o{ returns : ""
  reservations ||--o{ charges : "danos, perdas, atrasos"
  reservations ||--o{ payments : ""
  reservations ||--o{ deposits : "cauções"
  decoServices }o--o{ decoPackages : "incluídos"
  decoServices ||--o{ reservations : "serviços da reserva"
```

## Colecções

| Grupo | Colecção | Conteúdo |
|---|---|---|
| Acesso | `users`, `perms` | utilizadores (palavra-passe só como hash PBKDF2-SHA256 com sal, 150 000 iterações), perfil, bloqueio após 5 tentativas; permissões por perfil editáveis |
| Empresa | `settings` | nome, NUIT, contactos, logótipo, dados bancários, % de sinal, caução, multa por atraso e encargo por dano, condições do contrato |
| Armazém | `categories`, `locations`, `products`, `movements` | materiais e brinquedos (preço por dia e por hora, custo de reposição, stock mínimo, dados de segurança e inspecção); cada movimento guarda as variações de total, alugado, manutenção e danificado |
| Compras e manutenção | `suppliers`, `purchases`, `maintenance` | aquisições (entrada + despesa automática); manutenção correctiva, preventiva ou inspecção (custo vira despesa) |
| Clientes | `clients` | particular ou empresa, NUIT (9 dígitos), contactos |
| Decoração | `decoServices`, `decoPackages` | serviços com elementos e materiais necessários; pacotes de serviços |
| Reservas e eventos | `reservations` | dados do evento, datas de entrega e devolução, materiais (por dia ou por hora), serviços, desconto, sinal, estado e histórico de estados |
| Aluguer | `contracts`, `deliveries`, `returns`, `charges` | contrato com caução e condições; entregas e devoluções parciais com fotografias; encargos |
| Finanças | `payments`, `deposits`, `expenses` | recebimentos (com recibo), cauções, despesas; anulações com motivo, nunca apagadas |
| Sistema | `audit` | quem fez o quê e quando |

## Como são calculados os números

**Stock** (por material) = soma dos movimentos:
- Total, alugado, em manutenção e danificado vêm de cada movimento (entrada, saída, envio para manutenção, entrega, devolução, dano, perda, abate).
- Disponível no armazém = total − alugado − manutenção − danificado.

**Disponibilidade num período** = capacidade (total − manutenção − danificado) − pico diário ocupado por reservas **confirmadas, em preparação ou em execução** nesse período (o que já voltou deixa de contar; devoluções em atraso contam até hoje). Reservas pendentes não ocupam stock. A confirmação volta a verificar.

**Saldo da reserva** = total (materiais + serviços − desconto) + encargos não perdoados − recebimentos válidos. A caução não conta como pagamento.

**Encargos na devolução:** dano = unidades × custo de reposição × % de dano; perda = unidades × custo de reposição; atraso = dias × % por dia × valor diário das unidades.

**Resultados:** receita = recebimentos válidos do período (inclui cauções retidas); lucro = receita − despesas válidas; fluxo de caixa = receita sem cauções retidas + cauções recebidas − despesas − cauções devolvidas.

## Sincronização
Ao sincronizar, cada registo é comparado pelo `id`: fica a versão com `_u` mais recente; registos novos dos dois lados são mantidos; apagados são removidos nos dois. Números repetidos (ex.: duas reservas RES-2026-0005 criadas em aparelhos sem internet) são corrigidos automaticamente. Se dois aparelhos sem internet reservarem o mesmo material para a mesma data, o sistema mostra o alerta **Sobre-reserva** para resolver.
