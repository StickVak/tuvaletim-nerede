import { useEffect, useRef } from 'react';

/** Açık pencereler (iç içe açılanlarda yalnızca en üstteki klavyeyi yönetir) */
const stack: HTMLElement[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Pencere (dialog) odak yönetimi: açılışta odak pencerenin içine alınır, Tab/Shift+Tab pencerenin içinde döner,
 * kapanınca odak pencereyi açan öğeye geri verilir. onEscape verilirse Esc ile kapanır (genel Esc App.tsx'te).
 * trap: false → odak içeri alınır ve geri verilir ama Tab dışarı çıkabilir (masaüstündeki yan panel gibi).
 */
export function useDialogFocus<T extends HTMLElement>({ onEscape, trap = true, active = true }: { onEscape?: () => void; trap?: boolean; active?: boolean } = {}) {
  const ref = useRef<T>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;

  useEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = () => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    // Açılışta: autofocus'lu öğe varsa ona (tarayıcı verir), yoksa pencerenin kendisine
    if (!root.contains(document.activeElement)) {
      if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      root.focus({ preventScroll: true });
    }
    stack.push(root);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== root) return;
      if (e.key === 'Escape' && escape.current) {
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== 'Tab' || !trap) return;
      const list = items();
      if (!list.length) return e.preventDefault();
      const first = list[0];
      const last = list[list.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey && (cur === first || cur === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && cur === last) {
        e.preventDefault();
        first.focus();
      } else if (!root.contains(cur)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(root), 1);
      // Odak pencerenin içindeyse (ya da kayboldıysa) açan öğeye geri ver
      if (opener && opener.isConnected && (!document.activeElement || document.activeElement === document.body || root.contains(document.activeElement))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [active, trap]);

  return ref;
}
