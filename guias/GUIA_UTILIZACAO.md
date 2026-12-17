# Guia de utilização

Este guia segue o trabalho do dia-a-dia, do armazém ao fecho financeiro. Os botões que cada pessoa vê dependem do seu perfil.

## Primeiro acesso (Administrador)

1. Abra o sistema e crie a conta do Administrador: nome, utilizador e palavra-passe (mínimo 8 caracteres, com letras e números). Não há palavra-passe padrão.
2. **Configurações**: nome da empresa, NUIT, contactos, logótipo (aparece nos contratos e recibos), dados bancários/M-Pesa, condições do contrato e regras de cálculo (sinal %, multa por atraso %/dia, encargo por dano %).
3. **Configurações › Localizações**: crie as zonas do armazém (ex.: "Armazém 1 — Prateleira A").
4. **Utilizadores**: crie uma conta para cada funcionário com o perfil certo. A palavra-passe temporária aparece uma vez no ecrã; entregue-a ao funcionário (terá de a mudar).
5. **Sincronizar e cópias**: ligue a sincronização para usar o sistema no telemóvel e no portátil (ver abaixo).
6. Se usou os dados de demonstração para formação, apague-os em **Sincronizar e cópias › Apagar dados de demonstração** antes de começar a trabalhar a sério.


### Registar o material (rápido)
- **Armazém › Tipos de material**: registe os tipos (ex.: *Cadeiras*, *Talheres*).
- **Registar vários** (em *Materiais e stock* ou em *Adicionar material* ao lado de cada tipo): escreva de uma vez *Cadeiras azuis*, *Cadeiras verdes*, *Garfos*, *Colheres*… com a quantidade, o preço por dia e o custo de reposição.
- Na reserva, escreva **a quantidade a alugar ao lado de cada material**; o sistema mostra quantos estão livres.

## O fluxo completo de um evento

| # | Passo | Onde |
|---|---|---|
| 1 | Registar o material no armazém | Materiais e stock › Novo material |
| 2 | Registar o cliente | Clientes › Novo cliente |
| 3 | Consultar disponibilidade | Disponibilidade (ou directamente no formulário da reserva) |
| 4 | Criar a reserva / orçamento | Reservas › Nova reserva |
| 5 | Enviar o orçamento e confirmar | Reserva › Orçamento (imprimir/PDF) › Confirmar reserva |
| 6 | Registar o sinal | Reserva › Registar pagamento / sinal |
| 7 | Gerar e imprimir o contrato | Reserva › Gerar contrato (abre logo a impressão); depois em **Contratos** › Imprimir |
| 8 | Preparar os materiais | Reserva › Ficha de entrega (imprimir e marcar) |
| 9 | Registar a entrega | Reserva › Registar entrega (ou Entregas e devoluções) |
| 10 | Registar a devolução | Reserva › Registar devolução (ou Entregas e devoluções) |
| 11 | Verificar o estado dos materiais | Na devolução: bom estado / danificado / em falta |
| 12 | Stock actualizado | Automático |
| 13 | Fechar e acertar contas | Reserva › pagamento final |

### 1. Materiais
- O **código** é criado automaticamente pelo prefixo da categoria (ex.: CAD-0001).
- Indique a **quantidade inicial**: fica registada como entrada no histórico.
- **Custo de reposição** é usado para calcular encargos de danos e perdas.
- Para brinquedos insufláveis, preencha idade, capacidade, preço por hora, transporte, montagem e o **intervalo de inspecção** (o sistema avisa quando a próxima inspecção se aproxima).
- Na ficha do material: **Entrada**, **Saída/abate**, **Ajuste**, **Marcar danificado**, **Reparado internamente**, **Enviar para manutenção**, **Transferir localização**. Tudo fica no histórico com o utilizador, a data, a quantidade e o motivo.
- Não é possível alterar a quantidade total editando a ficha: use sempre entradas e saídas, para manter o histórico.

### 4. Reserva
- Escolha o cliente, o tipo de evento, a data e as datas de **entrega** e **devolução** dos materiais. A disponibilidade de cada material aparece ao lado para esse período.
- Clique nos materiais para os adicionar e ajuste as quantidades. Se pedir mais do que existe, o sistema avisa e **não deixa gravar**.
- Brinquedos podem ser cobrados à hora ou ao dia. Ao adicionar um brinquedo com custo de transporte, o transporte é sugerido automaticamente.
- Adicione serviços (transporte, montagem, desmontagem, acompanhamento) e decorações/pacotes. Num serviço de decoração, use "Reservar os materiais necessários" para cativar também os materiais do armazém.
- Os totais, o desconto e o sinal são calculados automaticamente (e recalculados no servidor ao gravar).

### 5. Estados da reserva
- **Pendente / Em análise**: orçamento. Ainda **não ocupa** stock.
- **Confirmada**: o sistema volta a verificar a disponibilidade e só confirma se houver quantidade. A partir daqui o material fica cativo para esse período.
- **Em preparação**: contrato gerado. **Em execução**: há materiais com o cliente. **Concluída**: tudo devolvido.
- **Cancelada**: liberta os materiais. Não é possível cancelar se já houver materiais com o cliente.

### 9 e 10. Entregas e devoluções
- Pode entregar e receber **por partes** (ex.: 100 cadeiras hoje, 50 amanhã).
- Na devolução, para cada material indique quantas voltaram em bom estado, danificadas e em falta. O sistema:
  - devolve ao stock as que estão boas;
  - passa as danificadas para "danificadas" (não aparecem como disponíveis até serem reparadas);
  - retira do inventário as que faltam;
  - calcula automaticamente os encargos de dano, perda e atraso, que passam a fazer parte da dívida do cliente.
- Marque **Devolução final** para encerrar o contrato quando já não vai haver mais entregas.
- Imprima os **comprovativos** de entrega e devolução para assinatura.

### 13. Fecho
- Encargos de danos, perdas e atrasos somam-se à dívida da reserva; registe o pagamento final no separador **Pagamentos**.
- Encargos podem ser perdoados (com motivo) por quem tem permissão.

## Finanças
- **Recebimentos**: os pagamentos de reservas registam-se na reserva; aqui pode registar outras receitas. Cada recebimento tem recibo imprimível.
- **Despesas**: combustível, salários, energia, água, renda, etc. Despesas de aquisições e manutenções são criadas automaticamente.
- **Erros**: recebimentos e despesas não se editam nem apagam. Use **Anular** (com motivo); fica registado na auditoria.
- **Resumo financeiro**: mês, trimestre, ano ou período à escolha, com receita bruta, despesas, lucro operacional, valores a receber e recebidos.

## Relatórios
Escolha o relatório, aplique filtros (datas, categoria, cliente, estado) e exporte em **PDF** ou **Excel**. Todos os números vêm da base de dados.

## Notificações
O sino no topo mostra os alertas: novas reservas por confirmar, eventos nos próximos 3 dias, entregas e recolhas, devoluções em atraso, stock abaixo do mínimo, inspecções de equipamentos e pagamentos pendentes.

## Perfis

| Perfil | Pode |
|---|---|
| Administrador | tudo, incluindo utilizadores, permissões, configuração, auditoria, cópias e anulações |
| Gestor | clientes, reservas (criar, confirmar, cancelar), contratos, decoração, consulta financeira, relatórios |
| Responsável do armazém | materiais, entradas/saídas, manutenção, aquisições, fornecedores, entregas e devoluções |
| Financeiro | recebimentos, despesas, dívidas, relatórios financeiros |
| Funcionário | as suas tarefas, registo de entregas e devoluções, consulta de stock |

O Administrador pode ajustar estas permissões em **Utilizadores › Permissões por perfil**.

Nota de segurança: os perfis controlam o que cada pessoa vê e faz no sistema. Como os dados ficam no aparelho, proteja também o telemóvel ou portátil com bloqueio de ecrã.

## Dicas
- Use a **pesquisa** no topo para encontrar qualquer material, cliente, reserva ou contrato pelo nome, código, telefone ou número.
- No telemóvel, o menu abre no botão do canto superior esquerdo. Os formulários de entrega e devolução permitem tirar fotografias com a câmara.
- Para imprimir qualquer documento ou guardá-lo em PDF, use o botão "Imprimir / Guardar PDF".

## Instalar no telemóvel e no portátil
Abra https://mausse2000-hue.github.io/gestao-eventos/ e instale:
- **Android (Chrome)**: toque em **Instalar** no aviso (ou menu ⋮ › **Instalar aplicação**).
- **iPhone/iPad (Safari)**: **Partilhar** › **Adicionar ao ecrã principal**.
- **Portátil (Chrome ou Edge)**: ícone de instalar na barra de endereço.

Depois funciona sem internet.

## Usar no telemóvel e no portátil com os mesmos dados
1. Crie uma chave GitHub com a permissão **gist** (o botão está em Sincronizar e cópias).
2. No aparelho que já tem os dados: **Sincronizar e cópias** › cole a chave › **Ligar sincronização**.
3. No outro aparelho, no ecrã inicial: **Já uso o sistema noutro aparelho** › cole a mesma chave › entre com o seu utilizador.

O indicador no topo mostra "Sincronizado", "Alterações por enviar" ou "Sem internet · guardado no aparelho". As fotografias das entregas e devoluções ficam só no aparelho onde foram tiradas.

Sem conta GitHub: use **Enviar para outro aparelho** (gera um ficheiro) e, no outro, **Juntar dados recebidos**.

## Cópias de segurança
Em **Sincronizar e cópias**, descarregue uma cópia todas as semanas e guarde-a fora do aparelho. Para recuperar, use **Restaurar cópia**. Também pode exportar todos os dados para Excel.
