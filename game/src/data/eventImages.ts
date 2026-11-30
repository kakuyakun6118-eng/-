// Version 70:歴史の事件の一枚絵の登録(public/events/ev_<事件のID>.webp)。無い事件は undefined(画面は「未制作」と出す。ほかの絵で代用しない)
const inline = import.meta.glob("../../public/events/*.{webp,png,jpg,jpeg}", { eager: true, query: "?inline", import: "default" }) as Record<string, string>;
const byId = new Map<string, string>();
for (const [path, url] of Object.entries(inline)) {
  const m = /\/ev_([a-z0-9_]+)\.[a-z]+$/i.exec(path);
  if (m) byId.set(m[1], url);
}
/** 事件の一枚絵(無ければ undefined) */
export function eventImageOf(eventId: string): string | undefined {
  return byId.get(eventId);
}
/** 登録されている一枚絵の事件のID(台帳・点検用) */
export function eventImageIds(): string[] {
  return [...byId.keys()];
}
