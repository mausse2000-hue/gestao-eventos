// Estrutura dos dados. Cada registo tem id, _c (criado) e _u (última alteração),
// usados para juntar os dados de vários aparelhos sem perder nada.
import type { PermissionCode } from "./permissions";

export interface Rec { id: string; _c: number; _u: number }

export type RoleCode = "ADMIN" | "GESTOR" | "ARMAZEM" | "FINANCEIRO" | "FUNCIONARIO";

export interface Settings {
  name: string; nuit: string; phone: string; email: string; address: string; logo: string;
  bank: string; mobileMoney: string;
  signalPct: number; lateFeePct: number; damagePct: number;
  terms: string; currency: "MT";
  expenseCategories?: string[];
  shareCapital?: number; shareCapitalDate?: string;
}

export interface User extends Rec {
  name: string; login: string; phone: string; role: RoleCode; active: boolean;
  salt: string; hash: string; mustChange: boolean; failed: number; lockedUntil: number;
}

export interface Category extends Rec { name: string; prefix: string; kind: "MATERIAL" | "BRINQUEDO" }
export interface Location extends Rec { name: string; notes: string }
export interface Supplier extends Rec { name: string; phone: string; email: string; address: string; nuit: string; notes: string }

export interface Product extends Rec {
  code: string; name: string; categoryId: string; description: string;
  color: string; size: string; material: string; unit: string; condition: string;
  purchaseCost: number; replacementCost: number;
  /** priceDay = preço a retalho por dia; priceWholesale = preço por grosso por dia (0 = igual ao retalho). */
  priceDay: number; priceHour: number; priceWholesale?: number;
  locationId: string; minStock: number; active: boolean; notes: string;
  // brinquedos
  ageMin: number; ageMax: number; capacity: number; transportCost: number; assemblyCost: number;
  power: string; needsSupervisor: boolean; safety: string; inspectEveryDays: number; lastInspection: string;
}

export type MovementType =
  | "ENTRADA" | "SAIDA" | "AJUSTE_POSITIVO" | "AJUSTE_NEGATIVO" | "TRANSFERENCIA" | "ENVIO_MANUTENCAO"
  | "RETORNO_MANUTENCAO" | "MARCAR_DANIFICADO" | "SAIDA_ALUGUER" | "DEVOLUCAO" | "DEVOLUCAO_DANIFICADO"
  | "PERDA" | "ABATE" | "REPARADO" | "ENVIO_MANUTENCAO_DANIFICADO" | "ABATE_MANUTENCAO";

/** Cada movimento guarda as variações: o stock é sempre a soma dos movimentos. */
export interface Movement extends Rec {
  productId: string; date: string; type: MovementType; qty: number;
  dTotal: number; dRented: number; dMaint: number; dDamaged: number;
  ref: string; reason: string; userId: string; fromLoc?: string; toLoc?: string; unitCost?: number;
}

export interface Maintenance extends Rec {
  number: string; productId: string; qty: number; kind: string; sentDate: string; supplierId: string;
  description: string; cost: number; status: "EM_CURSO" | "CONCLUIDA"; doneDate: string; fixed: number; scrapped: number;
}

export interface PurchaseLine { productId: string; qty: number; unitCost: number }
export interface Purchase extends Rec { number: string; date: string; supplierId: string; lines: PurchaseLine[]; total: number; notes: string; method: string }

export interface Client extends Rec {
  code: string; name: string; kind: "PARTICULAR" | "EMPRESA"; phone: string; phone2: string; email: string;
  address: string; nuit: string; contact: string; notes: string;
  /** Tabela de preços habitual do cliente (retalhista ou grossista). */
  priceTier?: PriceTier;
}

export interface DecoService extends Rec {
  code: string; name: string; description: string; elements: string[]; price: number; durationHours: number;
  staff: number; materials: { productId: string; qty: number }[]; active: boolean;
}
export interface DecoPackage extends Rec {
  code: string; name: string; description: string; serviceIds: string[]; price: number; active: boolean;
  materials: { productId: string; qty: number }[];
}

/** Retalho = clientes finais; Grosso = revendedores / grandes quantidades. */
export type PriceTier = "RETALHO" | "GROSSO";

export type ResStatus = "PENDENTE" | "EM_ANALISE" | "CONFIRMADA" | "EM_PREPARACAO" | "EM_EXECUCAO" | "CONCLUIDA" | "CANCELADA";

export interface ResItem { productId: string; qty: number; unit: "DIA" | "HORA"; periods: number; unitPrice: number }
export interface ResService {
  key: string; type: string; description: string; qty: number; unitPrice: number;
  decoServiceId?: string; packageId?: string; status: string; assignedTo?: string;
}

export interface Reservation extends Rec {
  number: string; clientId: string; eventType: string; eventName: string; eventDate: string;
  startTime: string; endTime: string; venue: string; guests: number; contact: string;
  deliveryDate: string; returnDate: string; status: ResStatus;
  items: ResItem[]; services: ResService[]; discount: number; advance: number; notes: string;
  priceTier?: PriceTier;
  cancelReason: string; confirmedAt: number;
  history: { at: number; status: string; userId: string; note?: string }[];
  createdBy: string;
}

export interface Contract extends Rec {
  number: string; reservationId: string; date: string; terms: string;
  status: "ACTIVO" | "EM_CURSO" | "ENCERRADO" | "CANCELADO"; closedAt: string;
}

export interface Delivery extends Rec {
  number: string; reservationId: string; date: string; items: { productId: string; qty: number }[];
  receivedBy: string; notes: string; userId: string; photos: string[];
}
export interface Return extends Rec {
  number: string; reservationId: string; date: string;
  items: { productId: string; good: number; damaged: number; missing: number }[];
  notes: string; userId: string; final: boolean; photos: string[];
}

export interface Charge extends Rec {
  reservationId: string; type: "DANO" | "PERDA" | "ATRASO" | "OUTRO"; description: string; amount: number;
  date: string; waived: boolean; waiveReason: string;
}

export interface Payment extends Rec {
  number: string; date: string; amount: number; method: string; type: string; category: string;
  reservationId: string; clientId: string; description: string; userId: string;
  void: boolean; voidReason: string;
}

export interface Expense extends Rec {
  number: string; date: string; category: string; description: string; amount: number; method: string;
  supplierId: string; ref: string; userId: string; void: boolean; voidReason: string;
}

export interface Audit extends Rec { at: number; userId: string; action: string; entity: string; detail: string }

export const TABLES = [
  "users", "categories", "locations", "suppliers", "products", "movements", "maintenance", "purchases",
  "clients", "decoServices", "decoPackages", "reservations", "contracts", "deliveries", "returns",
  "charges", "payments", "expenses", "audit",
] as const;
export type TableName = (typeof TABLES)[number];

export interface DB {
  version: 1;
  settings: Settings;
  perms: Record<RoleCode, PermissionCode[]>;
  _meta: { settings: number; perms: number };
  _del: Record<string, number>;
  users: User[]; categories: Category[]; locations: Location[]; suppliers: Supplier[];
  products: Product[]; movements: Movement[]; maintenance: Maintenance[]; purchases: Purchase[];
  clients: Client[]; decoServices: DecoService[]; decoPackages: DecoPackage[];
  reservations: Reservation[]; contracts: Contract[]; deliveries: Delivery[]; returns: Return[];
  charges: Charge[]; payments: Payment[]; expenses: Expense[]; audit: Audit[];
}
