// Catálogo de permissões e perfis padrão (o Administrador pode ajustar em Utilizadores › Permissões).

export const PERMISSIONS = {
  "dashboard.view": { name: "Ver painel principal", module: "Painel" },
  "stock.view": { name: "Consultar stock e catálogo", module: "Armazém" },
  "stock.manage": { name: "Registar e editar materiais, fornecedores e compras", module: "Armazém" },
  "stock.movements": { name: "Entradas, saídas, transferências, danos e manutenção", module: "Armazém" },
  "stock.delete": { name: "Eliminar materiais", module: "Armazém" },
  "clients.view": { name: "Consultar clientes", module: "Clientes" },
  "clients.manage": { name: "Registar e editar clientes", module: "Clientes" },
  "reservations.view": { name: "Consultar reservas e calendário", module: "Reservas" },
  "reservations.manage": { name: "Criar e editar reservas", module: "Reservas" },
  "reservations.confirm": { name: "Confirmar e cancelar reservas", module: "Reservas" },
  "contracts.view": { name: "Consultar contratos", module: "Alugueres" },
  "contracts.manage": { name: "Gerar contratos e gerir encargos", module: "Alugueres" },
  "logistics.operate": { name: "Registar entregas e devoluções", module: "Logística" },
  "decoration.view": { name: "Consultar serviços de decoração", module: "Decoração" },
  "decoration.manage": { name: "Gerir serviços e pacotes de decoração", module: "Decoração" },
  "finance.view": { name: "Consultar finanças", module: "Finanças" },
  "finance.manage": { name: "Registar recebimentos, despesas e cauções", module: "Finanças" },
  "finance.void": { name: "Anular operações financeiras", module: "Finanças" },
  "reports.view": { name: "Relatórios operacionais", module: "Relatórios" },
  "reports.finance": { name: "Relatórios financeiros", module: "Relatórios" },
  "tasks.view": { name: "Ver tarefas (entregas e devoluções)", module: "Tarefas" },
  "users.manage": { name: "Gerir utilizadores e permissões", module: "Sistema" },
  "settings.manage": { name: "Configuração do sistema", module: "Sistema" },
  "audit.view": { name: "Consultar auditoria", module: "Sistema" },
  "backup.manage": { name: "Cópias de segurança", module: "Sistema" },
} as const;

export type PermissionCode = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionCode[];

export const ROLES: Record<string, { name: string; description: string; permissions: PermissionCode[] }> = {
  ADMIN: { name: "Administrador", description: "Acesso total ao sistema", permissions: ALL_PERMISSIONS },
  GESTOR: {
    name: "Gestor",
    description: "Reservas, clientes, alugueres e consulta financeira",
    permissions: [
      "dashboard.view", "stock.view", "clients.view", "clients.manage", "reservations.view", "reservations.manage",
      "reservations.confirm", "contracts.view", "contracts.manage", "decoration.view", "decoration.manage",
      "finance.view", "reports.view", "tasks.view",
    ],
  },
  ARMAZEM: {
    name: "Responsável do armazém",
    description: "Stock, entradas e saídas, entregas, devoluções e manutenção",
    permissions: [
      "dashboard.view", "stock.view", "stock.manage", "stock.movements", "reservations.view", "contracts.view",
      "logistics.operate", "decoration.view", "reports.view", "tasks.view",
    ],
  },
  FINANCEIRO: {
    name: "Financeiro",
    description: "Receitas, despesas, pagamentos e relatórios financeiros",
    permissions: [
      "dashboard.view", "clients.view", "reservations.view", "contracts.view", "finance.view", "finance.manage",
      "reports.view", "reports.finance",
    ],
  },
  FUNCIONARIO: {
    name: "Funcionário",
    description: "Tarefas atribuídas, registo de entregas e devoluções",
    permissions: ["tasks.view", "stock.view", "contracts.view", "logistics.operate"],
  },
};
