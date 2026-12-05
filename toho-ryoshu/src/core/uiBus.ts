// Phaser → React への画面操作の要求（会話を開く・一言表示など）
type Handler = (e: UiEvent) => void;
export type UiEvent =
  | { type: 'talk'; charId: string }
  | { type: 'inspect'; text: string }
  | { type: 'toast'; text: string }
  | { type: 'facility'; facilityId: string | null };

const handlers = new Set<Handler>();
export const uiBus = {
  on(h: Handler) { handlers.add(h); return () => { handlers.delete(h); }; },
  emit(e: UiEvent) { for (const h of handlers) h(e); },
};
