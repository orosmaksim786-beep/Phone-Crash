import {
  DollarSign,
  Flame,
  ShieldCheck,
  ShoppingBag,
  Thermometer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PHONE_SPECS, type LabTelemetry } from '../types/lab';

interface TopHudProps {
  telemetry: LabTelemetry;
  muted: boolean;
  onToggleMute: () => void;
  onOpenShop: () => void;
}

export function TopHud({ telemetry, muted, onToggleMute, onOpenShop }: TopHudProps) {
  const temp = Math.round(telemetry.temperature);
  const integrity = Math.round(telemetry.integrity);
  const cash = Math.round(telemetry.cash);
  const spec = PHONE_SPECS[telemetry.modelId];

  const isWarning = temp >= 85 || telemetry.thermalStage === 'warning';
  const isCritical = temp >= 100 || telemetry.isBurnedOut || telemetry.thermalStage === 'runaway';

  const tempColor = isCritical ? 'text-red-400' : isWarning ? 'text-amber-400' : 'text-cyan-300';
  const intColor = integrity <= 30 ? 'text-red-400' : integrity <= 65 ? 'text-amber-400' : 'text-emerald-400';

  const stageLabel = telemetry.isBurnedOut
    ? 'Сгорел'
    : telemetry.thermalStage === 'runaway'
      ? 'Возгорание'
      : isWarning
        ? 'Перегрев'
        : spec.shortName;

  return (
    <header
      className="fixed top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-white/10 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 14, 22, 0.9)' }}
    >
      {/* Left: Brand & FLUX */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-cyan-400/15 border border-cyan-400/35 shrink-0">
          <Flame className="w-4 h-4 text-cyan-300" aria-hidden="true" />
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2 min-w-0">
          <h1
            className="text-base sm:text-lg font-extrabold tracking-wide text-slate-50 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            PHONE LAB &amp; CRASH 3D
          </h1>
          <span className="text-[11px] font-semibold tracking-wider text-cyan-300/90 whitespace-nowrap shrink-0">
            · FLUX
          </span>
        </div>
      </div>

      {/* Right: Metrics + Shop Button + Mute */}
      <div className="flex items-center gap-3 sm:gap-5 shrink-0">
        {/* Cash balance */}
        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <DollarSign className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <div className="flex flex-col leading-none">
            <span className="text-[10px] text-slate-400 font-medium">Баланс</span>
            <span
              className="text-sm sm:text-base font-bold tabular-nums text-emerald-300"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              ${cash}
            </span>
          </div>
        </div>

        <span className="hidden sm:block h-6 w-px bg-white/10" aria-hidden="true" />

        {/* Temperature */}
        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <Thermometer className={`w-4 h-4 ${tempColor}`} aria-hidden="true" />
          <div className="flex flex-col leading-none">
            <span className="text-[10px] text-slate-400 font-medium">Температура</span>
            <span
              className={`text-sm sm:text-base font-bold tabular-nums ${tempColor}`}
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {temp}°C
            </span>
          </div>
        </div>

        <span className="hidden sm:block h-6 w-px bg-white/10" aria-hidden="true" />

        {/* Integrity */}
        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <ShieldCheck className={`w-4 h-4 ${intColor}`} aria-hidden="true" />
          <div className="flex flex-col leading-none">
            <span className="text-[10px] text-slate-400 font-medium">Целостность · {stageLabel}</span>
            <span
              className={`text-sm sm:text-base font-bold tabular-nums ${intColor}`}
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {integrity}%
            </span>
          </div>
        </div>

        {/* Shop button */}
        <button
          type="button"
          onClick={onOpenShop}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
        >
          <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Магазин телефонов</span>
          <span className="sm:hidden">Магазин</span>
        </button>

        {/* Mute toggle */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          title={muted ? 'Включить звук' : 'Выключить звук'}
          className="w-9 h-9 rounded-lg border border-white/12 flex items-center justify-center text-slate-200 hover:bg-white/10 hover:text-cyan-300 transition-colors shrink-0 cursor-pointer"
          style={{ backgroundColor: 'rgba(20, 26, 38, 0.92)' }}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
