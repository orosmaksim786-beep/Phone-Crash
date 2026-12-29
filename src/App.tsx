import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Flame, RotateCcw } from 'lucide-react';
import { TopHud } from './components/TopHud';
import { BottomDock } from './components/BottomDock';
import { ShopModal } from './components/ShopModal';
import { LabSceneController } from './three/labScene';
import {
  INITIAL_TELEMETRY,
  TOOL_LIST,
  type InteractionMode,
  type LabTelemetry,
  type PhoneModelId,
  type ToolId,
} from './types/lab';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LabSceneController | null>(null);

  const [activeTool, setActiveTool] = useState<ToolId>('hammer');
  const [telemetry, setTelemetry] = useState<LabTelemetry>(INITIAL_TELEMETRY);
  const [muted, setMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [rewardBanner, setRewardBanner] = useState('');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controller = new LabSceneController(
      container,
      (next) => setTelemetry(next),
      (lost) => setContextLost(lost)
    );
    sceneRef.current = controller;

    return () => {
      controller.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Show brief cash reward toast when lastRewardSeq increments
  useEffect(() => {
    if (!telemetry.lastRewardText || telemetry.lastRewardSeq === 0) return;
    setRewardBanner(telemetry.lastRewardText);
    const id = window.setTimeout(() => setRewardBanner(''), 1800);
    return () => window.clearTimeout(id);
  }, [telemetry.lastRewardSeq, telemetry.lastRewardText]);

  // Keyboard shortcuts: WASD/Arrows for Snake, 1-4 tools, H collapse dock, R reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (shopOpen) {
        if (e.key === 'Escape') setShopOpen(false);
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') {
        sceneRef.current?.handleSnakeKey('up');
        return;
      }
      if (key === 'arrowdown' || key === 's') {
        sceneRef.current?.handleSnakeKey('down');
        return;
      }
      if (key === 'arrowleft' || key === 'a') {
        sceneRef.current?.handleSnakeKey('left');
        return;
      }
      if (key === 'arrowright' || key === 'd') {
        sceneRef.current?.handleSnakeKey('right');
        return;
      }
      if (key === 'h') {
        setDockCollapsed((prev) => !prev);
        return;
      }
      if (key === 'r') {
        sceneRef.current?.resetPhone();
        return;
      }
      const matched = TOOL_LIST.find((t) => t.hotkey === key);
      if (matched) {
        setActiveTool(matched.id);
        sceneRef.current?.setMode('tools');
        sceneRef.current?.setTool(matched.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shopOpen]);

  const handleSelectMode = (mode: InteractionMode) => {
    sceneRef.current?.setMode(mode);
  };

  const handleSelectTool = (tool: ToolId) => {
    setActiveTool(tool);
    sceneRef.current?.setTool(tool);
  };

  const handleBuyOrSelect = (id: PhoneModelId) => {
    sceneRef.current?.buyOrSelectModel(id);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      sceneRef.current?.setMuted(next);
      return next;
    });
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#080b10]">
      {/* Isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="3D-лаборатория Phone Lab & Crash 3D"
      />

      {/* Top HUD */}
      <TopHud
        telemetry={telemetry}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenShop={() => setShopOpen(true)}
      />

      {/* Reward toast notification (non-intrusive top-right below HUD) */}
      {rewardBanner && !telemetry.isBurnedOut && (
        <div
          className="fixed top-20 right-4 z-20 px-3 py-1.5 rounded-lg border border-emerald-400/40 text-xs font-bold text-emerald-300 pointer-events-none whitespace-nowrap"
          style={{ backgroundColor: 'rgba(6, 38, 28, 0.92)' }}
        >
          {rewardBanner}
        </div>
      )}

      {/* Thermal burnout alert banner */}
      {telemetry.isBurnedOut && (
        <div
          className="fixed top-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-xl border border-red-500/50 text-red-100 pointer-events-auto"
          style={{ backgroundColor: 'rgba(69, 10, 10, 0.92)' }}
        >
          <Flame className="w-4 h-4 text-orange-400 shrink-0" aria-hidden="true" />
          <span className="text-xs sm:text-sm font-bold whitespace-nowrap">
            Аккумулятор сгорел! Экран полностью отключён.
          </span>
          <button
            type="button"
            onClick={() => sceneRef.current?.resetPhone()}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Починить</span>
          </button>
        </div>
      )}

      {/* Shop modal */}
      <ShopModal
        open={shopOpen}
        cash={telemetry.cash}
        unlockedModels={telemetry.unlockedModels}
        activeModel={telemetry.modelId}
        onClose={() => setShopOpen(false)}
        onBuyOrSelect={handleBuyOrSelect}
      />

      {/* WebGL context lost fallback */}
      {contextLost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ backgroundColor: 'rgba(8, 11, 16, 0.95)' }}
        >
          <div className="max-w-sm w-full rounded-2xl border border-white/15 p-6 text-center bg-[#0f1520]">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-3" />
            <h2 className="text-lg font-bold text-slate-100 mb-2">
              Контекст WebGL временно потерян
            </h2>
            <p className="text-sm text-slate-400 mb-4">
              Обновите страницу, чтобы восстановить 3D-лабораторию.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold cursor-pointer"
            >
              Обновить страницу
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <BottomDock
        activeTool={activeTool}
        telemetry={telemetry}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
        onSelectMode={handleSelectMode}
        onSelectTool={handleSelectTool}
        onResetPhone={() => sceneRef.current?.resetPhone()}
        onReturnPhone={() => sceneRef.current?.returnPhoneToCenter()}
        onGoHomeApp={() => sceneRef.current?.goHomeApp()}
        onTogglePress={(active) => sceneRef.current?.togglePress(active)}
      />
    </main>
  );
}
