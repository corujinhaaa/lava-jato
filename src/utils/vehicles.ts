import type { Customer, VehicleCategory } from '../types/lavajato';

export interface VehicleCategoryMeta {
  id: VehicleCategory;
  label: string;
  shortLabel: string;
  multiplier: number;
  surchargeLabel: string;
  examples: string;
}

export const VEHICLE_CATEGORIES: VehicleCategoryMeta[] = [
  {
    id: 'hatch',
    label: 'Hatch / Pequeno',
    shortLabel: 'Hatch',
    multiplier: 1,
    surchargeLabel: 'Preço base',
    examples: 'Onix, HB20, Polo, Argo, Kwid',
  },
  {
    id: 'seda',
    label: 'Sedã / Médio',
    shortLabel: 'Sedã',
    multiplier: 1.15,
    surchargeLabel: '+15%',
    examples: 'Civic, Corolla, Virtus, Jetta',
  },
  {
    id: 'suv',
    label: 'SUV / Crossover',
    shortLabel: 'SUV',
    multiplier: 1.3,
    surchargeLabel: '+30%',
    examples: 'Compass, Corolla Cross, Creta, Tracker',
  },
  {
    id: 'picape',
    label: 'Picape / Caminhonete',
    shortLabel: 'Picape',
    multiplier: 1.45,
    surchargeLabel: '+45%',
    examples: 'Hilux, Toro, Ranger, S10, Strada',
  },
  {
    id: 'grande',
    label: 'Van / Grande / Luxo',
    shortLabel: 'Grande',
    multiplier: 1.6,
    surchargeLabel: '+60%',
    examples: 'SW4, Defender, BMW X5, Porsche, Sprinter',
  },
];

export interface VehicleCatalogEntry {
  keyword: string;
  displayName: string;
  category: VehicleCategory;
  uberHint?: 'uberx' | 'comfort' | 'black';
}

/** Curated catalog of common Brazilian vehicles sorted by longest keyword on match */
export const VEHICLE_MODEL_CATALOG: VehicleCatalogEntry[] = [
  // Vans / Grandes / Luxo 7 lugares
  { keyword: 'corolla cross', displayName: 'Toyota Corolla Cross', category: 'suv', uberHint: 'black' },
  { keyword: 'range rover', displayName: 'Range Rover', category: 'grande', uberHint: 'black' },
  { keyword: 'eclipse cross', displayName: 'Mitsubishi Eclipse Cross', category: 'suv', uberHint: 'black' },
  { keyword: 'trailblazer', displayName: 'Chevrolet Trailblazer', category: 'grande', uberHint: 'black' },
  { keyword: 'land rover', displayName: 'Land Rover', category: 'grande', uberHint: 'black' },
  { keyword: 'commander', displayName: 'Jeep Commander', category: 'grande', uberHint: 'black' },
  { keyword: 'discovery', displayName: 'Land Rover Discovery', category: 'grande', uberHint: 'black' },
  { keyword: 'defender', displayName: 'Land Rover Defender', category: 'grande', uberHint: 'black' },
  { keyword: 'sprinter', displayName: 'Mercedes-Benz Sprinter', category: 'grande' },
  { keyword: 'ducato', displayName: 'Fiat Ducato', category: 'grande' },
  { keyword: 'master', displayName: 'Renault Master', category: 'grande' },
  { keyword: 'transit', displayName: 'Ford Transit', category: 'grande' },
  { keyword: 'pajero', displayName: 'Mitsubishi Pajero', category: 'grande', uberHint: 'black' },
  { keyword: 'cayenne', displayName: 'Porsche Cayenne', category: 'grande', uberHint: 'black' },
  { keyword: 'macan', displayName: 'Porsche Macan', category: 'grande', uberHint: 'black' },
  { keyword: 'bmw x7', displayName: 'BMW X7', category: 'grande', uberHint: 'black' },
  { keyword: 'bmw x6', displayName: 'BMW X6', category: 'grande', uberHint: 'black' },
  { keyword: 'bmw x5', displayName: 'BMW X5', category: 'grande', uberHint: 'black' },
  { keyword: 'velar', displayName: 'Range Rover Velar', category: 'grande', uberHint: 'black' },
  { keyword: 'carnival', displayName: 'Kia Carnival', category: 'grande', uberHint: 'black' },
  { keyword: 'sw4', displayName: 'Toyota Hilux SW4', category: 'grande', uberHint: 'black' },
  { keyword: 'q7', displayName: 'Audi Q7', category: 'grande', uberHint: 'black' },
  { keyword: 'q8', displayName: 'Audi Q8', category: 'grande', uberHint: 'black' },
  { keyword: 'gls', displayName: 'Mercedes-Benz GLS', category: 'grande', uberHint: 'black' },
  { keyword: 'gle', displayName: 'Mercedes-Benz GLE', category: 'grande', uberHint: 'black' },
  { keyword: 'furgão', displayName: 'Furgão / Van', category: 'grande' },
  { keyword: 'furgao', displayName: 'Furgão / Van', category: 'grande' },
  { keyword: 'van', displayName: 'Van', category: 'grande' },
  { keyword: 'spin', displayName: 'Chevrolet Spin', category: 'grande', uberHint: 'comfort' },
  { keyword: 'doblo', displayName: 'Fiat Doblò', category: 'grande' },
  { keyword: 'doblò', displayName: 'Fiat Doblò', category: 'grande' },

  // Picapes / Caminhonetes
  { keyword: 'rampage', displayName: 'RAM Rampage', category: 'picape' },
  { keyword: 'maverick', displayName: 'Ford Maverick', category: 'picape' },
  { keyword: 'silverado', displayName: 'Chevrolet Silverado', category: 'picape' },
  { keyword: 'frontier', displayName: 'Nissan Frontier', category: 'picape' },
  { keyword: 'amarok', displayName: 'VW Amarok', category: 'picape' },
  { keyword: 'ranger', displayName: 'Ford Ranger', category: 'picape' },
  { keyword: 'hilux', displayName: 'Toyota Hilux', category: 'picape' },
  { keyword: 'triton', displayName: 'Mitsubishi L200 Triton', category: 'picape' },
  { keyword: 'l200', displayName: 'Mitsubishi L200', category: 'picape' },
  { keyword: 'f-150', displayName: 'Ford F-150', category: 'picape' },
  { keyword: 'f150', displayName: 'Ford F-150', category: 'picape' },
  { keyword: 'montana', displayName: 'Chevrolet Montana', category: 'picape' },
  { keyword: 'saveiro', displayName: 'VW Saveiro', category: 'picape' },
  { keyword: 'strada', displayName: 'Fiat Strada', category: 'picape' },
  { keyword: 'oroch', displayName: 'Renault Oroch', category: 'picape' },
  { keyword: 'toro', displayName: 'Fiat Toro', category: 'picape' },
  { keyword: 's10', displayName: 'Chevrolet S10', category: 'picape' },
  { keyword: 'ram', displayName: 'RAM', category: 'picape' },
  { keyword: 'picape', displayName: 'Picape', category: 'picape' },
  { keyword: 'caminhonete', displayName: 'Caminhonete', category: 'picape' },

  // SUVs / Crossovers
  { keyword: 'fastback', displayName: 'Fiat Fastback', category: 'suv', uberHint: 'comfort' },
  { keyword: 'renegade', displayName: 'Jeep Renegade', category: 'suv', uberHint: 'comfort' },
  { keyword: 'ecosport', displayName: 'Ford EcoSport', category: 'suv', uberHint: 'comfort' },
  { keyword: 'compass', displayName: 'Jeep Compass', category: 'suv', uberHint: 'black' },
  { keyword: 'tracker', displayName: 'Chevrolet Tracker', category: 'suv', uberHint: 'comfort' },
  { keyword: 't-cross', displayName: 'VW T-Cross', category: 'suv', uberHint: 'comfort' },
  { keyword: 'tcross', displayName: 'VW T-Cross', category: 'suv', uberHint: 'comfort' },
  { keyword: 'tiguan', displayName: 'VW Tiguan', category: 'suv', uberHint: 'black' },
  { keyword: 'creta', displayName: 'Hyundai Creta', category: 'suv', uberHint: 'comfort' },
  { keyword: 'kicks', displayName: 'Nissan Kicks', category: 'suv', uberHint: 'comfort' },
  { keyword: 'nivus', displayName: 'VW Nivus', category: 'suv', uberHint: 'comfort' },
  { keyword: 'pulse', displayName: 'Fiat Pulse', category: 'suv', uberHint: 'comfort' },
  { keyword: 'duster', displayName: 'Renault Duster', category: 'suv', uberHint: 'comfort' },
  { keyword: 'captur', displayName: 'Renault Captur', category: 'suv', uberHint: 'comfort' },
  { keyword: 'haval', displayName: 'GWM Haval H6', category: 'suv', uberHint: 'black' },
  { keyword: 'tiggo', displayName: 'CAOA Chery Tiggo', category: 'suv', uberHint: 'black' },
  { keyword: 'hr-v', displayName: 'Honda HR-V', category: 'suv', uberHint: 'comfort' },
  { keyword: 'hrv', displayName: 'Honda HR-V', category: 'suv', uberHint: 'comfort' },
  { keyword: 'zr-v', displayName: 'Honda ZR-V', category: 'suv', uberHint: 'black' },
  { keyword: 'zrv', displayName: 'Honda ZR-V', category: 'suv', uberHint: 'black' },
  { keyword: 'cr-v', displayName: 'Honda CR-V', category: 'suv', uberHint: 'black' },
  { keyword: 'rav4', displayName: 'Toyota RAV4', category: 'suv', uberHint: 'black' },
  { keyword: 'taos', displayName: 'VW Taos', category: 'suv', uberHint: 'black' },
  { keyword: 'song', displayName: 'BYD Song Plus', category: 'suv', uberHint: 'black' },
  { keyword: 'yuan', displayName: 'BYD Yuan Plus', category: 'suv', uberHint: 'black' },
  { keyword: 'ix35', displayName: 'Hyundai ix35', category: 'suv', uberHint: 'comfort' },
  { keyword: 'tucson', displayName: 'Hyundai Tucson', category: 'suv', uberHint: 'comfort' },
  { keyword: 'santa fe', displayName: 'Hyundai Santa Fe', category: 'suv', uberHint: 'black' },
  { keyword: 'kardian', displayName: 'Renault Kardian', category: 'suv', uberHint: 'comfort' },
  { keyword: 'territory', displayName: 'Ford Territory', category: 'suv', uberHint: 'black' },
  { keyword: 'bronco', displayName: 'Ford Bronco Sport', category: 'suv', uberHint: 'black' },
  { keyword: 'bmw x1', displayName: 'BMW X1', category: 'suv', uberHint: 'black' },
  { keyword: 'bmw x3', displayName: 'BMW X3', category: 'suv', uberHint: 'black' },
  { keyword: 'audi q3', displayName: 'Audi Q3', category: 'suv', uberHint: 'black' },
  { keyword: 'audi q5', displayName: 'Audi Q5', category: 'suv', uberHint: 'black' },
  { keyword: 'gla', displayName: 'Mercedes-Benz GLA', category: 'suv', uberHint: 'black' },
  { keyword: 'glb', displayName: 'Mercedes-Benz GLB', category: 'suv', uberHint: 'black' },
  { keyword: 'glc', displayName: 'Mercedes-Benz GLC', category: 'suv', uberHint: 'black' },
  { keyword: 'suv', displayName: 'SUV', category: 'suv', uberHint: 'comfort' },
  { keyword: 'crossover', displayName: 'Crossover', category: 'suv', uberHint: 'comfort' },

  // Sedãs / Médios
  { keyword: 'onix plus', displayName: 'Chevrolet Onix Plus', category: 'seda', uberHint: 'comfort' },
  { keyword: 'etios sedan', displayName: 'Toyota Etios Sedan', category: 'seda', uberHint: 'uberx' },
  { keyword: 'yaris sedan', displayName: 'Toyota Yaris Sedan', category: 'seda', uberHint: 'comfort' },
  { keyword: 'city sedan', displayName: 'Honda City Sedan', category: 'seda', uberHint: 'comfort' },
  { keyword: 'hb20s', displayName: 'Hyundai HB20S', category: 'seda', uberHint: 'comfort' },
  { keyword: 'corolla', displayName: 'Toyota Corolla', category: 'seda', uberHint: 'black' },
  { keyword: 'civic', displayName: 'Honda Civic', category: 'seda', uberHint: 'black' },
  { keyword: 'virtus', displayName: 'VW Virtus', category: 'seda', uberHint: 'comfort' },
  { keyword: 'jetta', displayName: 'VW Jetta', category: 'seda', uberHint: 'black' },
  { keyword: 'cruze', displayName: 'Chevrolet Cruze', category: 'seda', uberHint: 'comfort' },
  { keyword: 'sentra', displayName: 'Nissan Sentra', category: 'seda', uberHint: 'black' },
  { keyword: 'versa', displayName: 'Nissan Versa', category: 'seda', uberHint: 'comfort' },
  { keyword: 'cronos', displayName: 'Fiat Cronos', category: 'seda', uberHint: 'comfort' },
  { keyword: 'voyage', displayName: 'VW Voyage', category: 'seda', uberHint: 'uberx' },
  { keyword: 'logan', displayName: 'Renault Logan', category: 'seda', uberHint: 'uberx' },
  { keyword: 'siena', displayName: 'Fiat Grand Siena', category: 'seda', uberHint: 'uberx' },
  { keyword: 'prisma', displayName: 'Chevrolet Prisma', category: 'seda', uberHint: 'uberx' },
  { keyword: 'cobalt', displayName: 'Chevrolet Cobalt', category: 'seda', uberHint: 'comfort' },
  { keyword: 'cerato', displayName: 'Kia Cerato', category: 'seda', uberHint: 'comfort' },
  { keyword: 'arrizo', displayName: 'CAOA Chery Arrizo', category: 'seda', uberHint: 'comfort' },
  { keyword: 'passat', displayName: 'VW Passat', category: 'seda', uberHint: 'black' },
  { keyword: 'fusion', displayName: 'Ford Fusion', category: 'seda', uberHint: 'black' },
  { keyword: 'accord', displayName: 'Honda Accord', category: 'seda', uberHint: 'black' },
  { keyword: 'audi a3', displayName: 'Audi A3', category: 'seda', uberHint: 'black' },
  { keyword: 'audi a4', displayName: 'Audi A4', category: 'seda', uberHint: 'black' },
  { keyword: 'bmw 320', displayName: 'BMW 320i', category: 'seda', uberHint: 'black' },
  { keyword: 'bmw 3', displayName: 'BMW Série 3', category: 'seda', uberHint: 'black' },
  { keyword: 'mercedes c', displayName: 'Mercedes-Benz Classe C', category: 'seda', uberHint: 'black' },
  { keyword: 'city', displayName: 'Honda City', category: 'seda', uberHint: 'comfort' },
  { keyword: 'king', displayName: 'BYD King', category: 'seda', uberHint: 'black' },
  { keyword: 'seal', displayName: 'BYD Seal', category: 'seda', uberHint: 'black' },
  { keyword: 'seda', displayName: 'Sedã', category: 'seda', uberHint: 'comfort' },
  { keyword: 'sedã', displayName: 'Sedã', category: 'seda', uberHint: 'comfort' },
  { keyword: 'sedan', displayName: 'Sedã', category: 'seda', uberHint: 'comfort' },

  // Hatches / Compactos
  { keyword: 'dolphin mini', displayName: 'BYD Dolphin Mini', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'dolphin', displayName: 'BYD Dolphin', category: 'hatch', uberHint: 'comfort' },
  { keyword: 'sandero', displayName: 'Renault Sandero', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'fiesta', displayName: 'Ford Fiesta', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'palio', displayName: 'Fiat Palio', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'celta', displayName: 'Chevrolet Celta', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'corsa', displayName: 'Chevrolet Corsa', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'march', displayName: 'Nissan March', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'yaris', displayName: 'Toyota Yaris Hatch', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'etios', displayName: 'Toyota Etios', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'onix', displayName: 'Chevrolet Onix', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'hb20', displayName: 'Hyundai HB20', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'polo', displayName: 'VW Polo', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'argo', displayName: 'Fiat Argo', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'mobi', displayName: 'Fiat Mobi', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'kwid', displayName: 'Renault Kwid', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'gol', displayName: 'VW Gol', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'fox', displayName: 'VW Fox', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'uno', displayName: 'Fiat Uno', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'fit', displayName: 'Honda Fit', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'up', displayName: 'VW Up!', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'ka', displayName: 'Ford Ka', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'c3', displayName: 'Citroën C3', category: 'hatch', uberHint: 'uberx' },
  { keyword: '208', displayName: 'Peugeot 208', category: 'hatch', uberHint: 'uberx' },
  { keyword: 'hatch', displayName: 'Hatch', category: 'hatch', uberHint: 'uberx' },
];

export const POPULAR_MODEL_SUGGESTIONS: string[] = Array.from(
  new Set(VEHICLE_MODEL_CATALOG.map((e) => e.displayName))
).sort((a, b) => a.localeCompare(b, 'pt-BR'));

/** Strips non-alphanumeric characters and uppercases plate for comparison */
export function normalizePlate(plate?: string): string {
  return (plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Validates old (ABC1234) or Mercosul (ABC1D23) Brazilian plates */
export function isValidBrazilPlateFormat(plate?: string): boolean {
  const clean = normalizePlate(plate);
  return /^[A-Z]{3}\d{4}$/.test(clean) || /^[A-Z]{3}\d[A-Z]\d{2}$/.test(clean);
}

/** Finds a matching catalog entry using longest keyword match first */
export function findCatalogEntryByModel(
  model?: string
): VehicleCatalogEntry | null {
  const raw = (model ?? '').trim().toLowerCase();
  if (raw.length < 2) return null;

  const sorted = [...VEHICLE_MODEL_CATALOG].sort(
    (a, b) => b.keyword.length - a.keyword.length
  );

  for (const entry of sorted) {
    // Use word-boundary matching for short keywords like "up", "ka", "c3", "q7"
    if (entry.keyword.length <= 3) {
      const escaped = entry.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(^|\\s|-)${escaped}(\\s|$|-)`, 'i');
      if (regex.test(raw)) return entry;
    } else if (raw.includes(entry.keyword)) {
      return entry;
    }
  }
  return null;
}

/** Infers vehicle qualification from model name when not explicitly stored */
export function inferVehicleCategory(model?: string): VehicleCategory {
  return findCatalogEntryByModel(model)?.category ?? 'hatch';
}

export interface VehicleIdentificationResult {
  matchedBy: 'placa_existente' | 'modelo' | 'padrao';
  confidence: 'exata' | 'modelo' | 'estimada';
  category: VehicleCategory;
  categoryMeta: VehicleCategoryMeta;
  matchedCustomer?: Customer;
  detectedModel?: string;
  detectedColor?: string;
  uberHint?: 'uberx' | 'comfort' | 'black';
  summaryText: string;
}

/** Identifies vehicle by existing registered plate first, then Brazilian model catalog */
export function identifyVehicleByPlateOrModel(input: {
  plate?: string;
  model?: string;
  customers?: Customer[];
}): VehicleIdentificationResult {
  const normalized = normalizePlate(input.plate);

  // 1) Exact match against already-registered customers by plate
  if (normalized.length >= 7 && input.customers && input.customers.length > 0) {
    const matchedCustomer = input.customers.find(
      (c) => normalizePlate(c.plate) === normalized
    );
    if (matchedCustomer) {
      const category = resolveCustomerVehicleCategory(matchedCustomer);
      const categoryMeta = getVehicleCategoryMeta(category);
      const entry = findCatalogEntryByModel(matchedCustomer.vehicleModel);
      return {
        matchedBy: 'placa_existente',
        confidence: 'exata',
        category,
        categoryMeta,
        matchedCustomer,
        detectedModel: matchedCustomer.vehicleModel,
        detectedColor: matchedCustomer.vehicleColor,
        uberHint: entry?.uberHint,
        summaryText: `Placa ${matchedCustomer.plate} encontrada no cadastro: ${matchedCustomer.vehicleModel} · ${categoryMeta.shortLabel} (${categoryMeta.surchargeLabel})`,
      };
    }
  }

  // 2) Match against Brazilian vehicle model catalog
  const entry = findCatalogEntryByModel(input.model);
  if (entry) {
    const categoryMeta = getVehicleCategoryMeta(entry.category);
    return {
      matchedBy: 'modelo',
      confidence: 'modelo',
      category: entry.category,
      categoryMeta,
      detectedModel: entry.displayName,
      uberHint: entry.uberHint,
      summaryText: `Modelo identificado: ${entry.displayName} · ${categoryMeta.shortLabel} (${categoryMeta.surchargeLabel})`,
    };
  }

  // 3) Fallback default
  const defaultMeta = getVehicleCategoryMeta('hatch');
  return {
    matchedBy: 'padrao',
    confidence: 'estimada',
    category: 'hatch',
    categoryMeta: defaultMeta,
    summaryText: isValidBrazilPlateFormat(input.plate)
      ? 'Placa válida (ainda não cadastrada). Informe o modelo para calcular automaticamente o porte e o preço.'
      : 'Informe a placa e o modelo para identificar automaticamente o porte e o preço.',
  };
}

export function getVehicleCategoryMeta(
  category?: VehicleCategory | null
): VehicleCategoryMeta {
  return (
    VEHICLE_CATEGORIES.find((c) => c.id === category) ?? VEHICLE_CATEGORIES[0]
  );
}

export function resolveCustomerVehicleCategory(
  customer?: Pick<Customer, 'vehicleCategory' | 'vehicleModel'> | null
): VehicleCategory {
  if (!customer) return 'hatch';
  return customer.vehicleCategory ?? inferVehicleCategory(customer.vehicleModel);
}

/** Calculates vehicle-adjusted service price rounded to whole BRL */
export function calcVehiclePrice(
  basePrice: number,
  category: VehicleCategory
): number {
  const meta = getVehicleCategoryMeta(category);
  return Math.round(basePrice * meta.multiplier);
}
