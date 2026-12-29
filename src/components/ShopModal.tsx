import { Check, Cpu, Droplets, Lock, Shield, X } from 'lucide-react';
import { PHONE_ORDER, PHONE_SPECS, type PhoneModelId } from '../types/lab';

interface ShopModalProps {
  open: boolean;
  cash: number;
  unlockedModels: PhoneModelId[];
  activeModel: PhoneModelId;
  onClose: () => void;
  onBuyOrSelect: (id: PhoneModelId) => void;
}

export function ShopModal({
  open,
  cash,
  unlockedModels,
  activeModel,
  onClose,
  onBuyOrSelect,
}: ShopModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 9, 15, 0.86)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-white/14 p-5 sm:p-6"
        style={{ backgroundColor: '#0e141f' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 pb-4 mb-5 border-b border-white/10">
          <div>
            <h2
              className="text-xl font-extrabold text-slate-50 tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Магазин телефонов FLUX
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Зарабатывайте $ в Бенчмарке, Змейке и на краш-тестах, чтобы открывать новые модели
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span
              className="text-lg font-bold text-emerald-400 tabular-nums"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              ${Math.round(cash)}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть магазин"
              className="w-9 h-9 rounded-lg border border-white/12 flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {PHONE_ORDER.map((id) => {
            const spec = PHONE_SPECS[id];
            const owned = unlockedModels.includes(id);
            const active = activeModel === id;
            const affordable = cash >= spec.price;

            return (
              <div
                key={id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                  active
                    ? 'border-cyan-400/70 bg-cyan-500/[0.06]'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3
                      className="text-base font-bold text-slate-50"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {spec.name}
                    </h3>
                    <span
                      className={`text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${
                        owned ? 'text-cyan-300' : affordable ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {owned ? 'Куплен' : spec.price === 0 ? 'Бесплатно' : `$${spec.price}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mb-4">{spec.tagline}</p>

                  {/* Spec Bars */}
                  <div className="space-y-2.5">
                    <StatRow icon={Shield} label="Прочность" value={spec.stats.armor} color="bg-amber-400" />
                    <StatRow icon={Droplets} label="Охлаждение" value={spec.stats.cooling} color="bg-cyan-400" />
                    <StatRow icon={Cpu} label="Доходность / CPU" value={spec.stats.power} color="bg-emerald-400" />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!owned && !affordable}
                  onClick={() => {
                    onBuyOrSelect(id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors min-h-[40px] ${
                    active
                      ? 'bg-white/10 text-cyan-200 border border-cyan-400/40 cursor-pointer'
                      : owned
                        ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 cursor-pointer'
                        : affordable
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                          : 'bg-white/[0.06] text-slate-500 cursor-not-allowed border border-white/8'
                  }`}
                >
                  {active ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Выбран сейчас</span>
                    </>
                  ) : owned ? (
                    <span>Выбрать</span>
                  ) : affordable ? (
                    <span>Купить за ${spec.price}</span>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Нужно ${spec.price}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StatRow({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: typeof Shield;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <Icon className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          <span>{label}</span>
        </span>
        <span className="tabular-nums font-semibold" style={{ fontFamily: 'var(--font-mono)' }}>
          {value}%
        </span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
