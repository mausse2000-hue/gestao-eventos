export const RESERVATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDENTE: { label: "Pendente", tone: "amber" },
  EM_ANALISE: { label: "Em análise", tone: "sky" },
  CONFIRMADA: { label: "Confirmada", tone: "emerald" },
  EM_PREPARACAO: { label: "Em preparação", tone: "violet" },
  EM_EXECUCAO: { label: "Em execução", tone: "brand" },
  CONCLUIDA: { label: "Concluída", tone: "slate" },
  CANCELADA: { label: "Cancelada", tone: "rose" },
};
export const CONTRACT_STATUS: Record<string, { label: string; tone: Tone }> = {
  ACTIVO: { label: "Activo (por entregar)", tone: "sky" },
  EM_CURSO: { label: "Em curso", tone: "brand" },
  ENCERRADO: { label: "Encerrado", tone: "slate" },
  CANCELADO: { label: "Cancelado", tone: "rose" },
};
export const DEPOSIT_STATUS: Record<string, { label: string; tone: Tone }> = {
  EM_POSSE: { label: "Em posse (a devolver)", tone: "amber" },
  DEVOLVIDA: { label: "Devolvida", tone: "slate" },
  RETIDA: { label: "Retida", tone: "rose" },
};
export type Tone = "amber" | "sky" | "emerald" | "violet" | "brand" | "slate" | "rose" | "gold";

export const EVENT_TYPES = [
  "Casamento", "Aniversário", "Baptizado", "Festa infantil", "Evento empresarial", "Conferência",
  "Festa escolar", "Graduação", "Outro",
];

export const CONDITION: Record<string, string> = { NOVO: "Novo", BOM: "Bom", RAZOAVEL: "Razoável", MAU: "Mau" };
export const CLIENT_TYPE: Record<string, string> = { PARTICULAR: "Particular", EMPRESA: "Empresa" };

export const MOVEMENT_TYPE: Record<string, { label: string; sign: 1 | -1 | 0 }> = {
  ENTRADA: { label: "Entrada de stock", sign: 1 },
  SAIDA: { label: "Saída definitiva", sign: -1 },
  AJUSTE_POSITIVO: { label: "Ajuste (+)", sign: 1 },
  AJUSTE_NEGATIVO: { label: "Ajuste (−)", sign: -1 },
  TRANSFERENCIA: { label: "Transferência de localização", sign: 0 },
  ENVIO_MANUTENCAO: { label: "Envio para manutenção", sign: 0 },
  RETORNO_MANUTENCAO: { label: "Regresso da manutenção", sign: 0 },
  MARCAR_DANIFICADO: { label: "Marcado como danificado", sign: 0 },
  SAIDA_ALUGUER: { label: "Saída para aluguer", sign: 0 },
  DEVOLUCAO: { label: "Devolução (bom estado)", sign: 0 },
  DEVOLUCAO_DANIFICADO: { label: "Devolução (danificado)", sign: 0 },
  PERDA: { label: "Perda", sign: -1 },
  ABATE: { label: "Abate de danificados", sign: -1 },
  REPARADO: { label: "Reparado internamente", sign: 0 },
  ENVIO_MANUTENCAO_DANIFICADO: { label: "Danificado enviado para manutenção", sign: 0 },
  ABATE_MANUTENCAO: { label: "Abatido na manutenção", sign: -1 },
};

export const SERVICE_TYPE: Record<string, string> = {
  ORNAMENTACAO: "Ornamentação / decoração",
  TRANSPORTE: "Transporte",
  MONTAGEM: "Montagem",
  DESMONTAGEM: "Desmontagem",
  ACOMPANHAMENTO: "Acompanhamento no evento",
  OUTRO: "Outro serviço",
};
export const EXECUTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  PLANEADO: { label: "Planeado", tone: "sky" },
  EM_EXECUCAO: { label: "Em execução", tone: "brand" },
  CONCLUIDO: { label: "Concluído", tone: "emerald" },
  CANCELADO: { label: "Cancelado", tone: "rose" },
};

export const PAYMENT_TYPE: Record<string, string> = {
  SINAL: "Sinal / adiantamento",
  PAGAMENTO: "Pagamento",
  MULTA: "Multa / indemnização",
  CAUCAO_RETIDA: "Caução retida",
  OUTRA_RECEITA: "Outra receita",
};
export const REVENUE_CATEGORY: Record<string, string> = {
  ALUGUER_MATERIAIS: "Aluguer de materiais",
  ORNAMENTACAO: "Serviços de ornamentação",
  BRINQUEDOS: "Aluguer de brinquedos",
  TRANSPORTE: "Transporte",
  MONTAGEM: "Montagem",
  SERVICOS_ADICIONAIS: "Serviços adicionais",
  MULTAS_INDEMNIZACOES: "Multas e indemnizações",
  OUTRAS: "Outras receitas",
};
export const PAYMENT_METHOD: Record<string, string> = {
  NUMERARIO: "Numerário",
  MPESA: "M-Pesa",
  EMOLA: "e-Mola",
  MKESH: "mKesh",
  TRANSFERENCIA: "Transferência bancária",
  POS: "POS / cartão",
  CHEQUE: "Cheque",
  CAUCAO: "Compensação com caução",
};
export const EXPENSE_CATEGORY: Record<string, string> = {
  AQUISICAO_MATERIAIS: "Aquisição de materiais",
  MANUTENCAO: "Manutenção",
  TRANSPORTE: "Transporte",
  COMBUSTIVEL: "Combustível",
  SALARIOS: "Salários",
  ENERGIA: "Energia",
  AGUA: "Água",
  RENDA: "Renda",
  COMUNICACOES: "Comunicações",
  OUTROS: "Outros custos operacionais",
};
export const CHARGE_TYPE: Record<string, string> = { DANO: "Dano", PERDA: "Perda", ATRASO: "Atraso", OUTRO: "Outro" };
export const MAINTENANCE_TYPE: Record<string, string> = { CORRECTIVA: "Correctiva", PREVENTIVA: "Preventiva", INSPECCAO: "Inspecção" };

export const DECORATION_ELEMENTS = [
  "Estruturas decorativas", "Painéis", "Mesas decorativas", "Arcos", "Iluminação", "Tapetes", "Flores naturais",
  "Flores artificiais", "Balões", "Cortinados", "Centros de mesa", "Mesa do bolo", "Passadeira", "Outros",
];
