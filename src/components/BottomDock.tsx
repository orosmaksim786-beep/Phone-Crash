import {
  ChevronDown,
  ChevronUp,
  Flame,
  Hammer,
  Hand,
  Home,
  RotateCcw,
  Shrink,
  Smartphone,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  TOOL_LIST,
  type InteractionMode,
  type LabTelemetry,
  type ToolId,
} from '../types/lab';

interface BottomDockProps {
  activeTool: ToolId;
  telemetry: LabTelemetry;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectMode: (mode: InteractionMode) => void;
  onSelectTool: (tool: ToolId) => void;
  onResetPhone: () => void;
  onReturnPhone: () => void;
  onGoHomeApp: () => void;
  onTogglePress: (active: boolean) => void;
}

const TOOL_ICONS: Record<ToolId, typeof Hammer> = {
  hammer: Hammer,
  press: Shrink,
  torch: Flame,
  taser: Zap,
};

const MODES: Array<{ id: InteractionMode; label: string; icon: typeof Smartphone }> = [
  { id: 'use', label: 'Пользоваться', icon: Smartphone },
  { id: 'throw', label: 'Бросать', icon: Hand },
  { id: 'tools', label: 'Инструменты', icon: Wrench },
];

export function BottomDock({
  activeTool,
  telemetry,
  collapsed,
  onToggleCollapse,
  onSelectMode,
  onSelectTool,
  onResetPhone,
  onReturnPhone,
  onGoHomeApp,
  onTogglePress,
}: BottomDockProps) {
  const mode = telemetry.mode;
  const currentToolInfo = TOOL_LIST.find((t) => t.id === activeTool) ?? TOOL_LIST[0];

  const hintText =
    mode === 'use'
      ? telemetry.activeApp === 'snake'
        ? 'Управление Змейкой: стрелки / WASD или кнопки на экране телефона'
        : 'Нажимайте прямо на иконки и кнопки на 3D-экране телефона'
      : mode === 'throw'
        ? 'Схватите телефон мышкой, раскрутите и отпустите, чтобы бросить об пол или стену'
        : currentToolInfo.hint;

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none"
      style={{ width: 'min(960px, 96vw)' }}
    >
      {/* Top tab row: context hint + collapse toggle */}
      <div className="flex items-center gap-2 mb-1.5 pointer-events-auto">
        {!collapsed && (
          <div
            className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-md border border-white/10 text-[11px] font-medium text-slate-300 whitespace-nowrap"
            style={{ backgroundColor: 'rgba(10, 14, 22, 0.88)' }}
          >
            <span>{hintText}</span>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-1.5 px-3 py-1 rounded-md border border-white/12 text-[11px] font-semibold text-slate-200 hover:text-cyan-300 hover:border-cyan-400/40 transition-colors cursor-pointer whitespace-nowrap"
          style={{ backgroundColor: 'rgba(10, 14, 22, 0.92)' }}
          title="Горячая клавиша H"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? 'Показать панель' : 'Скрыть панель'}</span>
        </button>
      </div>

      {/* Collapsible main dock */}
      <div
        className={`w-full rounded-2xl border border-white/12 p-2.5 sm:p-3 transition-transform duration-200 ease-out pointer-events-auto ${
          collapsed ? 'translate-y-[130%] opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
        }`}
        style={{ backgroundColor: 'rgba(10, 14, 22, 0.92)' }}
      >
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          {/* Primary 3-mode switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/8 overflow-x-auto">
            {MODES.map((m) => {
              const Icon = m.icon;
              const selected = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMode(m.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
                    selected
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:block h-8 w-px bg-white/10 shrink-0" aria-hidden="true" />

          {/* Context controls based on active mode */}
          <div className="flex items-center justify-between lg:justify-end gap-1.5 overflow-x-auto">
            {mode === 'use' && (
              <button
                type="button"
                onClick={onGoHomeApp}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/[0.12] hover:text-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Home className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Домой на экране</span>
              </button>
            )}

            {mode === 'throw' && (
              <button
                type="button"
                onClick={onReturnPhone}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/[0.12] hover:text-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Вернуть в руку</span>
              </button>
            )}

            {mode === 'tools' &&
              TOOL_LIST.map((tool) => {
                const Icon = TOOL_ICONS[tool.id];
                const isSelected = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onSelectTool(tool.id)}
                    onPointerDown={() => {
                      if (tool.id === 'press' && activeTool === 'press') {
                        onTogglePress(true);
                      }
                    }}
                    onPointerUp={() => {
                      if (tool.id === 'press') {
                        onTogglePress(false);
                      }
                    }}
                    onPointerLeave={() => {
                      if (tool.id === 'press' && telemetry.isPressing) {
                        onTogglePress(false);
                      }
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
                      isSelected
                        ? 'bg-cyan-400/20 text-cyan-200 border-cyan-400/60'
                        : 'bg-white/[0.04] text-slate-300 border-white/8 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-cyan-300' : 'text-slate-400'}`} aria-hidden="true" />
                    <span>{tool.label}</span>
                  </button>
                );
              })}

            <button
              type="button"
              onClick={onResetPhone}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/14 bg-white/[0.08] hover:bg-white/[0.15] text-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Новый / Починить</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
