import { reactive } from 'vue';

export type ToastKind = 'ok' | 'info' | 'warn' | 'danger';

export interface ToastItem {
  id: number;
  title: string;
  desc: string;
  kind: ToastKind;
}

const state = reactive<{ items: ToastItem[] }>({ items: [] });
let seq = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function useToastState() {
  return state;
}

export function dismissToast(id: number): void {
  const index = state.items.findIndex((item) => item.id === id);
  if (index === -1) return;
  state.items.splice(index, 1);
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
}

export function showToast(title: string, desc = '', kind: ToastKind = 'ok'): number {
  const id = ++seq;
  state.items.unshift({ id, title, desc, kind });
  if (state.items.length > 6) {
    const removed = state.items.pop();
    if (removed) dismissToast(removed.id);
  }
  timers.set(id, setTimeout(() => dismissToast(id), 4200));
  return id;
}

export function pauseToasts(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}

export function resumeToasts(): void {
  state.items.forEach((item, index) => {
    timers.set(item.id, setTimeout(() => dismissToast(item.id), 2600 + index * 500));
  });
}
