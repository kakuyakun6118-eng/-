import type { SupabaseClient } from "@supabase/supabase-js";
import type { Remote } from "./sync";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
/** 未設定のビルドでは外部通信を一切しない。 */
export const cloudEnabled = !!url && !!anon;

let client: Promise<SupabaseClient> | null = null;
const sb = () => (client ??= import("@supabase/supabase-js").then((m) =>
  m.createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })));

export async function currentUser(): Promise<{ id: string; email: string } | null> {
  const { data } = await (await sb()).auth.getSession();
  return data.session ? { id: data.session.user.id, email: data.session.user.email ?? "" } : null;
}
export async function signIn(email: string, password: string) {
  const { error } = await (await sb()).auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === "Invalid login credentials" ? "メールアドレスかパスワードが違います。" : `ログインできませんでした(${error.message})`);
}
export const signOut = async () => { await (await sb()).auth.signOut({ scope: "local" }); };

const TABLE = "life_command_state";
export function remoteFor(userId: string): Remote {
  const must = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
  return {
    async fetch() {
      const row = must(await (await sb()).from(TABLE).select("rev,data").eq("user_id", userId).maybeSingle());
      return row as { rev: number; data: unknown } | null;
    },
    async insert(state) {
      const { error } = await (await sb()).from(TABLE).insert({ user_id: userId, rev: 1, data: state });
      if (error?.code === "23505") return false;
      if (error) throw new Error(error.message);
      return true;
    },
    async update(state, expectRev) {
      const rows = must(await (await sb()).from(TABLE)
        .update({ rev: expectRev + 1, data: state, updated_at: new Date().toISOString() })
        .eq("user_id", userId).eq("rev", expectRev).select("rev"));
      return (rows as unknown[]).length === 1;
    },
  };
}
