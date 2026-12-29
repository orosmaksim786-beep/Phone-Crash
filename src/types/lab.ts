export type InteractionMode = 'use' | 'throw' | 'tools';

export type ToolId = 'hammer' | 'press' | 'torch' | 'taser';

export type PhoneModelId = 'budgetX1' | 'glassProMax' | 'titan3310' | 'cyberFlux';

export type VirtualAppId = 'home' | 'calc' | 'notes' | 'benchmark' | 'snake' | 'settings';

export type ThermalStage = 'normal' | 'warm' | 'warning' | 'runaway' | 'burned';

export interface PhoneSpec {
  id: PhoneModelId;
  name: string;
  shortName: string;
  tagline: string;
  price: number;
  width: number;
  height: number;
  depth: number;
  durability: number; // Overall structural resistance (higher = tougher)
  glassFragility: number; // Crack scale multiplier (higher = shatters easier)
  coolingPower: number; // Cooling rate & heat resistance (higher = stays cooler)
  performance: number; // Benchmark/app earning multiplier
  bodyColor: number;
  frameColor: number;
  accentColor: number;
  metalness: number;
  roughness: number;
  isBrick: boolean;
  hasWaterCooling: boolean;
  stats: {
    armor: number; // 0-100 display bar
    cooling: number; // 0-100 display bar
    power: number; // 0-100 display bar
  };
}

export const PHONE_ORDER: PhoneModelId[] = ['budgetX1', 'glassProMax', 'titan3310', 'cyberFlux'];

export const PHONE_SPECS: Record<PhoneModelId, PhoneSpec> = {
  budgetX1: {
    id: 'budgetX1',
    name: 'Бюджетник X1',
    shortName: 'X1',
    tagline: 'Пластиковый корпус · легко бьётся и быстро греется',
    price: 0,
    width: 1.48,
    height: 3.12,
    depth: 0.19,
    durability: 0.78,
    glassFragility: 1.25,
    coolingPower: 0.72,
    performance: 1.0,
    bodyColor: 0x243144,
    frameColor: 0x415066,
    accentColor: 0x38bdf8,
    metalness: 0.12,
    roughness: 0.64,
    isBrick: false,
    hasWaterCooling: false,
    stats: { armor: 30, cooling: 28, power: 40 },
  },
  glassProMax: {
    id: 'glassProMax',
    name: 'Glass Pro Max',
    shortName: 'Pro Max',
    tagline: 'Флагман из титана и стекла · мощный, но хрупкий экран',
    price: 180,
    width: 1.54,
    height: 3.24,
    depth: 0.17,
    durability: 1.05,
    glassFragility: 1.15,
    coolingPower: 1.05,
    performance: 1.65,
    bodyColor: 0x161b26,
    frameColor: 0xaab4c4,
    accentColor: 0x60a5fa,
    metalness: 0.9,
    roughness: 0.16,
    isBrick: false,
    hasWaterCooling: false,
    stats: { armor: 52, cooling: 58, power: 84 },
  },
  titan3310: {
    id: 'titan3310',
    name: 'Titan Armor 3310',
    shortName: '3310',
    tagline: 'Бронированный кирпич · почти неубиваем при бросках',
    price: 420,
    width: 1.4,
    height: 2.98,
    depth: 0.44,
    durability: 3.5,
    glassFragility: 0.28,
    coolingPower: 1.9,
    performance: 1.25,
    bodyColor: 0x1d2b44,
    frameColor: 0x9aa5b5,
    accentColor: 0x84cc16,
    metalness: 0.26,
    roughness: 0.52,
    isBrick: true,
    hasWaterCooling: false,
    stats: { armor: 98, cooling: 86, power: 52 },
  },
  cyberFlux: {
    id: 'cyberFlux',
    name: 'CyberPhone FLUX Edition',
    shortName: 'CyberFlux',
    tagline: 'Эксклюзив FLUX · неоновый корпус с водяным охлаждением',
    price: 780,
    width: 1.56,
    height: 3.26,
    depth: 0.21,
    durability: 1.85,
    glassFragility: 0.65,
    coolingPower: 2.45,
    performance: 2.5,
    bodyColor: 0x0b121e,
    frameColor: 0x16f0ff,
    accentColor: 0x00e5ff,
    metalness: 0.85,
    roughness: 0.2,
    isBrick: false,
    hasWaterCooling: true,
    stats: { armor: 82, cooling: 96, power: 100 },
  },
};

export interface ToolInfo {
  id: ToolId;
  label: string;
  hotkey: string;
  hint: string;
}

export const TOOL_LIST: ToolInfo[] = [
  { id: 'hammer', label: 'Молоток', hotkey: '1', hint: 'Кликните по телефону для удара' },
  { id: 'press', label: 'Пресс', hotkey: '2', hint: 'Удерживайте ЛКМ на телефоне или кнопке для сжатия' },
  { id: 'torch', label: 'Горелка', hotkey: '3', hint: 'Зажмите и водите по экрану для нагрева' },
  { id: 'taser', label: 'Шокер', hotkey: '4', hint: 'Кликните или удерживайте ЛКМ для разряда' },
];

export interface LabTelemetry {
  temperature: number; // °C (26 to 600+)
  integrity: number; // 0 to 100%
  batteryLevel: number; // 0 to 100%
  cash: number;
  unlockedModels: PhoneModelId[];
  modelId: PhoneModelId;
  mode: InteractionMode;
  activeApp: VirtualAppId;
  thermalStage: ThermalStage;
  isSwollen: boolean;
  isBurnedOut: boolean;
  isPressing: boolean;
  isOverheatLagging: boolean;
  flashlightOn: boolean;
  brightness: number;
  voltage: number;
  lastRewardText: string;
  lastRewardSeq: number;
  snakeScore: number;
}

export const INITIAL_TELEMETRY: LabTelemetry = {
  temperature: 28,
  integrity: 100,
  batteryLevel: 92,
  cash: 0,
  unlockedModels: ['budgetX1'],
  modelId: 'budgetX1',
  mode: 'use',
  activeApp: 'home',
  thermalStage: 'normal',
  isSwollen: false,
  isBurnedOut: false,
  isPressing: false,
  isOverheatLagging: false,
  flashlightOn: false,
  brightness: 1,
  voltage: 3.9,
  lastRewardText: '',
  lastRewardSeq: 0,
  snakeScore: 0,
};
