import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ToastMessage } from '../types';

/** Bu kadar kaydırılınca bildirim kapanır (px) */
const DISMISS_PX = 70;

/** Bildirim: yaylanarak girer; yana ya da yukarı kaydırılınca kapanır */
function Toast({ toast: t, onDismiss }: { toast: ToastMessage; onDismiss?: (id: number) => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [leaving, setLeaving] = useState<null | 'x' | 'y'>(null);
  const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertCircle : Info;
  const color = t.tone === 'success' ? 'text-green-400' : t.tone === 'error' ? 'text-red-400' : 'text-brand';

  const end = () => {
    if (!start.current) return;
    start.current = null;
    if (Math.abs(offset.x) > DISMISS_PX || offset.y < -DISMISS_PX / 2) {
      setLeaving(Math.abs(offset.x) > DISMISS_PX ? 'x' : 'y');
      window.setTimeout(() => onDismiss?.(t.id), 180);
    } else setOffset({ x: 0, y: 0 });
  };

  const dragging = start.current !== null;
  const tx = leaving === 'x' ? Math.sign(offset.x) * 420 : offset.x;
  const ty = leaving === 'y' ? -120 : Math.min(offset.y, 0);
  return (
    <div
      role="status"
      onPointerDown={(e) => {
        if (!onDismiss) return;
        start.current = { x: e.clientX, y: e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => start.current && setOffset({ x: e.clientX - start.current.x, y: e.clientY - start.current.y })}
      onPointerUp={end}
      onPointerCancel={end}
      className="tn-toast-in pointer-events-auto flex max-w-full touch-none select-none items-start gap-2.5 rounded-2xl bg-night px-4 py-3 text-sm font-medium text-white shadow-float"
      style={{
        transform: `translate(${tx}px, ${ty}px)`,
        opacity: leaving ? 0 : 1 - Math.min(Math.abs(offset.x) / 300, 0.5),
        transition: dragging ? 'none' : 'transform .3s cubic-bezier(.2,1.2,.4,1), opacity .2s',
      }}
    >
      <Icon size={18} className={`mt-px shrink-0 ${color}`} />
      <span>{t.text}</span>
    </div>
  );
}

export default function Toasts({ toasts, desktop, onDismiss }: { toasts: ToastMessage[]; desktop?: boolean; onDismiss?: (id: number) => void }) {
  return (
    <div
      className={`pointer-events-none absolute z-[60] flex flex-col items-center gap-2 px-4 ${
        desktop ? 'bottom-6 left-[432px] right-0' : 'inset-x-0 top-20'
      }`}
    >
      {toasts.map((t) => (
        <Toast key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
