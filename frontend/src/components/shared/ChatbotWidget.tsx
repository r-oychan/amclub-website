import { Suspense, lazy, startTransition, useEffect, useState } from 'react';
import { OPEN_CHATBOT_EVENT } from '../../lib/chatbot-events';

export interface ChatbotConfig {
  agentId: string | null;
  chatbotEnabled: boolean;
  voiceVisible: boolean;
  bubblePosition: 'bottom-right' | 'bottom-left';
  accentColor: string;
  panelTitle: string;
}

const loadPanelRuntime = () => import('./chatbot-panel-runtime');
const LazyChatbotPanelRuntime = lazy(loadPanelRuntime);

function FloatingButton({
  cfg,
  positionClasses,
  hidden,
  onOpen,
  onWarm,
}: {
  cfg: ChatbotConfig;
  positionClasses: { button: string };
  hidden: boolean;
  onOpen: () => void;
  onWarm: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerEnter={onWarm}
      onFocus={onWarm}
      aria-label="Open chatbot"
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      tabIndex={hidden ? -1 : 0}
      style={{ backgroundColor: cfg.accentColor }}
      className={`fixed ${positionClasses.button} bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 w-14 h-14 rounded-full text-white shadow-lg hover:scale-105 active:scale-95 transition-[transform,opacity] duration-200 cursor-pointer flex items-center justify-center ${
        hidden ? 'opacity-0 scale-75 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6" aria-hidden="true">
        <path d="M12 3C6.48 3 2 6.91 2 11.7c0 2.36 1.13 4.5 2.95 6.06L4 22l4.5-2.05c1.07.31 2.22.48 3.5.48 5.52 0 10-3.91 10-8.73S17.52 3 12 3z" />
      </svg>
    </button>
  );
}

function useChatbotConfig(): ChatbotConfig | null {
  const [cfg, setCfg] = useState<ChatbotConfig | null>(null);

  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.VITE_STRAPI_URL || '';
    fetch(`${base}/api/elevenlabs-chatbot/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Partial<ChatbotConfig> | null) => {
        if (cancelled || !data) return;
        setCfg({
          agentId: data.agentId ?? null,
          chatbotEnabled: data.chatbotEnabled ?? true,
          voiceVisible: data.voiceVisible ?? true,
          bubblePosition: data.bubblePosition ?? 'bottom-right',
          accentColor: data.accentColor ?? '#E52B50',
          panelTitle: data.panelTitle ?? 'Assistant',
        });
      })
      .catch(() => {
        if (!cancelled) setCfg(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return cfg;
}

export function ChatbotWidget() {
  const cfg = useChatbotConfig();
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);

  useEffect(() => {
    const onOpen = () => {
      void loadPanelRuntime();
      setEverOpened(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_CHATBOT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHATBOT_EVENT, onOpen);
  }, []);

  if (!cfg) return null;
  if (!cfg.chatbotEnabled || !cfg.agentId) return null;

  const positionClasses =
    cfg.bubblePosition === 'bottom-left'
      ? { button: 'left-4', panel: 'md:left-4', origin: 'origin-bottom-left' }
      : { button: 'right-4', panel: 'md:right-4', origin: 'origin-bottom-right' };

  return (
    <>
      {everOpened && (
        <Suspense fallback={null}>
          <LazyChatbotPanelRuntime
            cfg={cfg}
            positionClasses={positionClasses}
            open={open}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
      <FloatingButton
        cfg={cfg}
        positionClasses={positionClasses}
        hidden={open}
        onWarm={() => {
          void loadPanelRuntime();
        }}
        onOpen={() => {
          void loadPanelRuntime();
          setOpen(true);
          startTransition(() => {
            setEverOpened(true);
          });
        }}
      />
    </>
  );
}
