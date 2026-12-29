export type NavSection =
  | 'dashboard'
  | 'agendamentos'
  | 'avulso'
  | 'categorias'
  | 'uber'
  | 'motos'
  | 'clientes'
  | 'fidelidade'
  | 'planos'
  | 'financeiro'
  | 'estoque'
  | 'proximidade';

export type AppointmentStatus =
  | 'Pendente'
  | 'Confirmado'
  | 'Em lavagem'
  | 'Concluído'
  | 'Cancelado';

export type PlanTierId = 'essencial' | 'prime' | 'black';

export type ScreenThemeId = 'gestao' | PlanTierId;

export type PlanColorKey = 'sky' | 'emerald' | 'gold';

export interface PlanCategoryPrices {
  hatch: number;
  suv: number;
  picape: number;
}

export interface SubscriptionPlan {
  id: PlanTierId;
  name: string;
  tagline: string;
  /** Base monthly price (Hatch) kept for priority ordering and compatibility */
  priceMonthly: number;
  /** Monthly price separated by vehicle category (Hatch, SUV, Picape) */
  pricesByCategory?: PlanCategoryPrices;
  highlighted?: boolean;
  /** Distinct screen theme color key for this plan */
  colorKey: PlanColorKey;
  /** Human rank name displayed in club badges & queue */
  rankTitle: string;
  /** Human description of wash & booking priority */
  priorityDescription: string;
  /** Plan validity cycle in days (30 days) */
  durationDays?: number;
  /** Explicit non-cumulative wash policy shown to customers and ADM */
  nonCumulativeRule?: string;
  washesPerMonthLabel: string;
  maxWashesPerMonth: number | null; // null = ilimitado (até 1x/dia)
  includesInterior: boolean;
  includesWax: boolean;
  includesLeatherOzone: boolean;
  includesPriorityQueue: boolean;
  stampsMultiplier: number;
  partnerClubAccess: 'Básico' | 'Completo' | 'VIP + Convidado';
  guestPassPerMonth: number;
  features: string[];
}

export type VehicleCategory = 'hatch' | 'seda' | 'suv' | 'picape' | 'grande';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  vehicleModel: string;
  vehicleColor: string;
  plate: string;
  vehicleCategory?: VehicleCategory;
  planId: PlanTierId | null; // null = avulso
  stamps: number; // 0..goal
  totalWashes: number;
  rewardsRedeemed: number;
  whatsappOptIn: boolean;
  proximityOptIn: boolean;
  birthDate?: string; // YYYY-MM-DD
  birthdayFreeWashAvailable?: boolean;
  birthdayGiftSentYear?: number;
  birthdayGiftCouponCode?: string;
  lastProximityAlertAt?: string; // ISO string
  notes?: string;
  createdAt: string;
}

export type BookingSource = 'clube' | 'balcao';

export interface Appointment {
  id: string;
  customerId: string;
  customerName: string;
  vehicleLabel: string;
  vehicleCategory?: VehicleCategory;
  plate: string;
  service: string;
  price: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  status: AppointmentStatus;
  coveredByPlan: boolean;
  stampAwarded: boolean;
  bookingSource: BookingSource;
  /** Optional plan override captured when booked; defaults to customer's current plan */
  priorityPlanId?: PlanTierId | null;
  /** Manual bump when manager gives priority slot to club member */
  vipFastTrack?: boolean;
  /** 50% upfront deposit required for customer-initiated bookings */
  depositRequired?: boolean;
  depositPercent?: number;
  depositAmount?: number;
  remainingAmount?: number;
  depositPaid?: boolean;
  depositPaymentMethod?: PaymentMethod;
  depositPaidAt?: string;
  /** 15-minute arrival tolerance after scheduled time; no-show forfeits slot and 50% deposit */
  arrivalToleranceMinutes?: number;
  arrivalDeadlineTime?: string;
  noShowForfeited?: boolean;
  depositForfeited?: boolean;
  noShowAt?: string;
  managementConfirmed?: boolean;
  managementWhatsappNotifiedAt?: string;
  customerConfirmationSentAt?: string;
  notes?: string;
  createdAt: string;
}

export type PartnerCategory =
  | 'Cafeteria'
  | 'Padaria'
  | 'Barbearia'
  | 'Academia'
  | 'Auto'
  | 'Restaurante';

export interface PartnerOffer {
  id: string;
  name: string;
  category: PartnerCategory;
  benefitTitle: string;
  description: string;
  couponCode: string;
  distanceLabel: string;
  minRequirement: 'Todos os clientes' | 'Membros 3+ selos' | 'Assinantes';
  redemptions: number;
  imageUrl?: string;
  active: boolean;
}

export type NotificationType =
  | 'proximidade'
  | 'agendamento'
  | 'carro_pronto'
  | 'fidelidade'
  | 'parceiro'
  | 'assinatura'
  | 'aniversario';

export interface NotificationTemplate {
  id: string;
  type: NotificationType;
  label: string;
  description: string;
  body: string;
}

export type AppViewMode = 'adm' | 'cliente';

export interface NotificationLog {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  type: NotificationType;
  title?: string;
  message: string;
  distanceMeters?: number;
  channel: 'WhatsApp' | 'App + WhatsApp';
  status: 'Pronto para enviar' | 'Enviado';
  readByCustomer?: boolean;
  ctaAction?: 'agendar_lavagem' | 'ver_cartao' | 'ver_parceiros';
  createdAt: string;
}

export interface ProximityConfig {
  shopName: string;
  razaoSocial?: string;
  cnpj?: string;
  managementPhone?: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number; // default 1000
  cooldownMinutes: number;
  autoBrowserNotification: boolean;
  soundAlert: boolean;
}

export type PaymentMethod =
  | 'Plano do Clube'
  | 'PIX'
  | 'Cartão de Crédito'
  | 'Cartão de Débito'
  | 'Dinheiro';

export interface ServiceReceiptItem {
  id: string;
  description: string;
  price: number;
}

export interface ServiceReceipt {
  id: string;
  receiptNumber: string;
  appointmentId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicleLabel: string;
  vehicleCategory?: VehicleCategory;
  plate: string;
  planName: string;
  shopName: string;
  razaoSocial: string;
  cnpj: string;
  address: string;
  serviceName: string;
  items: ServiceReceiptItem[];
  totalPrice: number;
  coveredByPlan: boolean;
  paymentMethod: PaymentMethod;
  notes?: string;
  issuedAt: string;
}

export interface CustomerRadarPosition {
  customerId: string;
  dxMeters: number;
  dyMeters: number;
  wasInside: boolean;
}

export interface LoyaltySettings {
  stampsGoal: number;
  rewardLabel: string;
  doubleStampForPrime: boolean;
}

export interface ServiceOption {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export interface ExtraService {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: number;
  active: boolean;
}

export type FinancialEntryType = 'receita' | 'despesa';

export type FinancialEntryStatus = 'Pago' | 'Pendente';

export type FinancialEntryCategory =
  | 'Avulso & Extras'
  | 'Uber'
  | 'Assinatura Clube'
  | 'Produto / Insumo'
  | 'Água & Energia'
  | 'Aluguel'
  | 'Equipe / Comissão'
  | 'Equipamentos'
  | 'Marketing'
  | 'Impostos & Taxas'
  | 'Outros';

export type FinancialPaymentMethod = PaymentMethod | 'Boleto' | 'Transferência';

export type PixKeyType = 'CNPJ' | 'CPF' | 'E-mail' | 'Telefone' | 'Aleatória';

export interface FinancialEntry {
  id: string;
  type: FinancialEntryType;
  description: string;
  category: FinancialEntryCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: FinancialPaymentMethod;
  status: FinancialEntryStatus;
  referenceId?: string;
  notes?: string;
  createdAt: string;
}

export interface FinancialSettings {
  monthlyRevenueGoal: number;
  monthlyExpenseBudget: number;
  taxRatePercent: number;
  cardCreditFeePercent: number;
  cardDebitFeePercent: number;
  pixFeePercent: number;
  pixKey: string;
  pixKeyType: PixKeyType;
  pixReceiverName: string;
  cashOpeningBalance: number;
  closingDayOfMonth: number;
  defaultPaymentMethod: PaymentMethod;
  cashPasswordHash?: string;
  cashPasswordSalt?: string;
  acceptedMethods: {
    pix: boolean;
    creditCard: boolean;
    debitCard: boolean;
    cash: boolean;
    clubPlan: boolean;
  };
}

export type InventoryUnit = 'un' | 'L' | 'mL' | 'kg' | 'g' | 'pct' | 'gl';

export type InventoryCategory =
  | 'Shampoos & Químicos'
  | 'Ceras & Proteção'
  | 'Pneus & Plásticos'
  | 'Panos & Microfibra'
  | 'Equipamentos & EPI'
  | 'Outros';

export type InventoryMovementType = 'entrada' | 'saida' | 'ajuste';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  quantity: number;
  minQuantity: number;
  unitCost: number;
  supplier?: string;
  notes?: string;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName: string;
  type: InventoryMovementType;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  unitCost?: number;
  reason?: string;
  createdAt: string;
}

export interface UberPartnerGroup {
  id: string;
  groupName: string;
  leaderName: string;
  leaderPhone: string;
  estimatedMembers: number;
  couponCode: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  perks: string[];
  leaderPerks: string;
  washesTargetForLeaderFree: number;
  leaderCommissionPerWash: number;
  groupWashesCount: number;
  leaderFreeWashesAvailable: number;
  active: boolean;
  notes?: string;
  createdAt: string;
}

export type UberTierId = 'uberx' | 'comfort' | 'black';

export type MotoSizeId = 'baixa' | 'media' | 'alta';

export interface UberServicePricing {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  basePrice: number;
}

export interface MotoWashPricing {
  id: 'simples' | 'detalhada' | 'premium';
  name: string;
  tagline: string;
  durationMinutes: number;
  basePrice: number;
  highlights: string[];
}

export interface ServicePricingConfig {
  carWashes: ServiceOption[];
  uberStandardPrices: Record<VehicleCategory, number>;
  uberServices: UberServicePricing[];
  uberTierPrices: Record<UberTierId, number>;
  motoWashes: MotoWashPricing[];
  motoSizeMultipliers: Record<MotoSizeId, number>;
}

export interface AppData {
  customers: Customer[];
  appointments: Appointment[];
  partners: PartnerOffer[];
  plans: SubscriptionPlan[];
  templates: NotificationTemplate[];
  notifications: NotificationLog[];
  proximityConfig: ProximityConfig;
  radarPositions: Record<string, CustomerRadarPosition>;
  loyaltySettings: LoyaltySettings;
  receipts: ServiceReceipt[];
  extraServices: ExtraService[];
  financialEntries: FinancialEntry[];
  financialSettings: FinancialSettings;
  servicePricing: ServicePricingConfig;
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  uberGroups: UberPartnerGroup[];
  activeScreenTheme: ScreenThemeId;
}

export interface PublicQueueItem {
  position: number;
  status: 'Em lavagem' | 'Confirmado' | 'Pendente' | 'Concluído';
  vehicleSummary: string;
  plateMasked: string;
  time: string;
  vipFastTrack: boolean;
  isOwnVehicle: boolean;
  planLabel?: string;
}

export interface PublicQueueSnapshot {
  date: string;
  updatedAt: string;
  rampFree: boolean;
  activeCount: number;
  waitingCount: number;
  doneCount: number;
  totalToday: number;
  estimatedWaitMinutes: number;
  currentWash: PublicQueueItem | null;
  lineup: PublicQueueItem[];
  myPosition: number | null;
}

