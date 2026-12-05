// Version 87:会話を「選択肢」から「文字の入力」に変えるための部品。
//
// ・公開版(claude.ai の Artifact)では、ページの「Claude に聞く」機能(sample)を使い、
//   相手の人物になりきった自然な日本語の返事を作る。場面の分かれ道(結果のある場面)では、
//   打ちこんだ言葉が、どの答えにいちばん近いかを Claude に判断させ、その答えの結果(数値)をそのまま使う。
//   数値は前の選択肢と同じ。Claude は言葉を作るだけで、数値は決めない。
// ・手元で開いたとき(Claude が使えないとき)や、見る人が許可しなかったときは、
//   言葉の中の手がかり(語)で近い答えを選び、返事は台本の文を使う。
//
// 表現の決まり:性的な行為の描写はしない。口づけの直前・抱擁・帳の影・翌朝まで。相手は全員大人(18歳以上)。

export interface ChatOption {
  id: string;
  /** 前の選択肢の文(手がかりにも使う) */
  label: string;
}

export interface Persona {
  name: string;
  age: number;
  title: string;
  /** 人柄・生い立ち・好み(短い文) */
  about: string;
  /** 皇帝との間柄(恋人・妃 など)と、気持ちの強さ */
  bond: string;
  /** 呼びかけ(陛下/殿下) */
  sire: string;
  /** 皇帝の名(劉皓 など) */
  ruler: string;
  /** Version 90:話し方(性格と間柄で変わる。呼び方・敬語の程度) */
  style?: string;
}

/**
 * Version 90:数値を見せない設定のとき、結果の文の数値を言葉にする(「好意+4」→「好意が少し上がった」)。金の増減は数値のまま
 */
export function softEffect(text: string, numbers: boolean): string {
  if (numbers) return text;
  return text.replace(/([^\s・()()0-9+\-−]{1,8}?)([+\-−])(\d+(?:\.\d+)?)/g, (all, name: string, sign: string, n: string) => {
    if (name.startsWith("金")) return all;
    const big = Number(n) >= 8;
    return `${name}が${big ? "大きく" : "少し"}${sign === "+" ? "上がった" : "下がった"}`;
  });
}

/** 性格と間柄による話し方(呼び方・敬語の程度) */
export function styleOf(temper: string, stage: number, sire: string): string {
  const T: Record<string, string> = {
    gentle: "やわらかく穏やかな言葉。相手を気づかう",
    cheerful: "明るく、よく笑い、冗談も言う。言葉がはずむ",
    shy: "言葉少なで、照れると言いよどむ(……)。でも芯はある",
    clever: "理知的で、ときに鋭い問いを返す。皮肉もまじる",
    proud: "気位が高く、たやすく甘えない。はっきり物を言う",
    devoted: "情が深く、まっすぐに気持ちを言葉にする",
  };
  const near = stage >= 4 ? `恋人として、親しい言葉づかい(敬語はゆるめ)。呼び方は「${sire}」か、二人きりのときは名前で` : stage >= 2 ? `打ちとけた丁寧語。呼び方は「${sire}」` : `よそよそしい丁寧語。呼び方は「${sire}」`;
  return `${T[temper] ?? ""}。${near}`;
}

/** Version 90:心と記憶の文脈(ゲームの側が選んで渡す。全部の会話は送らない) */
export interface MindContext {
  /** 気持ちの言葉(数値は渡さない) */
  feel: string;
  /** いまの会話に関わる記憶 */
  memories: string[];
  /** 直近の会話(短期記憶) */
  recent: string[];
  /** 季節がめぐって、自分から思い出すこと */
  recall?: string;
}

export const EXPRS = ["normal", "smile", "joy", "sad", "angry", "puzzled", "surprised", "shy"] as const;
export type ChatExpr = (typeof EXPRS)[number];

/**
 * Claude の返事(構造化データ)を確かめる。許すのは「言葉」「表情」「覚えておくこと(短い文)」だけ。
 * 数値・関係・金・入宮などの変更は、Claude の返事では決して起きない(ゲームの側が決める)
 */
export function validateAi(raw: unknown): { reply: string; expr?: ChatExpr; remember?: string } | null {
  let v = raw;
  if (typeof v === "string") {
    const m = /\{[\s\S]*\}/.exec(v);
    if (!m) return null;
    try { v = JSON.parse(m[0]); } catch { return null; }
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.reply !== "string") return null;
  const reply = clean(o.reply).slice(0, 220);
  if (!reply) return null;
  const expr = typeof o.expr === "string" && (EXPRS as readonly string[]).includes(o.expr) ? (o.expr as ChatExpr) : undefined;
  const rem = typeof o.remember === "string" ? o.remember.replace(/[\n\r<>{}]/g, "").trim().slice(0, 60) : "";
  return { reply, expr, remember: rem || undefined };
}

export interface Turn {
  who: "you" | "her";
  text: string;
}

type Sample = ((input: unknown, opts?: Record<string, unknown>) => Promise<{ text: string }>) & { json?: (input: unknown, opts?: Record<string, unknown>) => Promise<unknown> };

let samplePromise: Promise<Sample | null> | null = null;
let refused = false;
/** 試験用:Claude の代わりの関数を差しこむ(null で外す) */
let override: Sample | null | undefined;

export function setChatSampleForTest(s: Sample | null | undefined): void {
  override = s;
  refused = false;
}

async function getSample(): Promise<Sample | null> {
  if (override !== undefined) return override;
  if (refused) return null;
  if (!samplePromise) {
    samplePromise = (async () => {
      const c = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
      if (!c?.use) return null;
      try {
        return ((await c.use("sample")) as Sample | null) ?? null;
      } catch {
        return null;
      }
    })();
  }
  return samplePromise;
}

/** Claude が使えるか(使えないときは台本の返事) */
export async function chatAvailable(): Promise<boolean> {
  return !!(await getSample());
}

const RULES = `決まり:
- 日本語で、その人物になりきって、1〜3文(80字ほどまで)で返事を書く。地の文や説明は書かない。かぎかっこも付けない。
- 時代は4世紀の中国(東晋・十六国のころ)。現代の言葉や物は出さない。
- 性的な行為の描写はしない。恋愛の表現は、口づけの直前・抱擁・手を取る・寄りそう、まで。
- 相手の言葉が乱暴・無礼なら、人物らしく傷ついたり、たしなめたりしてよい。迎合しすぎない。
- 人物の気持ちと意思を大事にする。いやなことは、はっきり断ってよい。`;

function personaText(p: Persona): string {
  return `あなたは「${p.name}」(${p.age}歳の大人の女性、${p.title})。${p.about}\n${p.ruler}(呼びかけは「${p.sire}」)との間柄:${p.bond}${p.style ? `\n話し方:${p.style}` : ""}`;
}

const RULES_MIND = `決まり:
- 日本語で、その人物になりきって返事を書く。言葉は1〜3文(90字ほどまで)。
- はじめに、表情・視線・仕草・声の調子を、短い地の文で丸かっこに入れてよい(例:(目を伏せて))。地の文は20字ほどまで。
- 相手(男性)の言葉や行動を、勝手に作らない。相手が言っていないことを、言ったことにしない。
- 相手がいま言った言葉の中身に、具体的に応じる。質問されたら、まずそれに答える。話をそらさない。
- 直近の会話で自分が使った言い回し・書き出し・語尾を、くり返さない。毎回、問い返しで終えない(ときどき問い返す程度)。
- 話し方(敬語の程度・呼び方)は、上の「話し方」に合わせる。地の文は、気持ちが動いたときだけ付ける。
- いつも相手に賛成しない。自分の意見を持ち、反論・質問・冗談・照れ・沈黙(……)も自然にまぜる。説明口調にしない。
- 下の「覚えていること」は、話の流れに合うときだけ、さりげなく触れる。覚えていないことを作らない。
- 時代は4世紀の中国(東晋・十六国のころ)。現代の言葉や物、後の時代の行事は出さない。
- 性的な行為の描写はしない。恋愛の表現は、口づけの直前・抱擁・手を取る・寄りそう、まで。
- 人物の気持ちと意思を大事にする。いやなことは、はっきり断ってよい。
- 返すのは次の形の JSON だけ:{"reply":"返事(地の文をふくむ)","expr":"normal|smile|joy|sad|angry|puzzled|surprised|shy のどれか","remember":"相手が話した、覚えておきたいこと(短く。無ければ空)"}`;

function historyText(h: Turn[], p: Persona): string {
  return h.slice(-8).map((t) => `${t.who === "you" ? `${p.ruler}` : p.name}:${t.text}`).join("\n");
}

function clean(s: string): string {
  return s.replace(/^[\s「『"]+|[\s」』"]+$/g, "").replace(/\n+/g, " ").slice(0, 200);
}

/** 書きかけの JSON から、reply の言葉だけを取り出す(閉じていなくてもよい) */
export function partialReply(t: string): string {
  const m = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(t);
  if (!m) return "";
  return m[1].replace(/\\n/g, " ").replace(/\\"/g, '"').replace(/\\$/, "");
}

/**
 * 返事の行を作る:先頭の地の文「(目を伏せて)」は、かぎかっこの外に小さく出す(Version 91)
 */
export function sayInto(el: HTMLElement, name: string, text: string): void {
  const m = /^\s*[((]([^))]{1,30})[))]\s*/.exec(text);
  el.replaceChildren();
  if (m) {
    const a = document.createElement("span");
    a.className = "ph-act";
    a.textContent = `(${m[1]})`;
    el.append(a);
  }
  el.append(document.createTextNode(`${name}「${m ? text.slice(m[0].length) : text}」`));
}

/** 自由な会話の返事。gist は台本の返事(気持ちの向き)。Claude が使えないときは gist をそのまま返す */
export async function chatReply(p: Persona, history: Turn[], said: string, gist: string, onText?: (t: string) => void, mind?: MindContext): Promise<{ text: string; byClaude: boolean; expr?: ChatExpr; remember?: string }> {
  const s = await getSample();
  if (!s) return { text: gist, byClaude: false };
  // Version 90:心と記憶があるときは、構造化データ(JSON)で返してもらい、確かめてから使う
  if (mind) {
    const prompt = `${personaText(p)}\nいまの気持ち:${mind.feel}\n\n覚えていること(大事な順):\n${mind.memories.map((m) => `- ${m}`).join("\n") || "- (まだ特に無い)"}\n\n${RULES_MIND}\n\n直近の会話:\n${mind.recent.join("\n") || historyText(history, p) || "(はじめて言葉を交わす)"}\n\n${p.ruler}がいま言った言葉:${said}\n\n(参考:手元で作った返事の例は「${gist}」。気持ちの向きだけ参考にし、言い回しは写さない)${mind.recall ? `\n(この会話で、自分から思い出して触れること:${mind.recall})` : ""}`;
    try {
      // Version 91:画面に返事を少しずつ出す(書きかけの JSON から「reply」の部分だけを取り出す)。待ち時間を短く感じるように
      let raw: unknown;
      if (onText || !s.json) {
        const r = await s(prompt, { modelTier: "quick", cache: false, onText: onText ? ({ text }: { text: string }) => { const part = partialReply(text); if (part) onText(part); } : undefined });
        raw = r.text;
        // JSON でなく、言葉だけが返ってきたときは、その言葉を返事として使う(表情・覚えることは無し)
        if (typeof raw === "string" && !raw.includes("{") && clean(raw)) raw = { reply: raw };
      } else raw = await s.json(prompt, { modelTier: "quick", cache: false });
      const v = validateAi(raw);
      if (v) { onText?.(v.reply); return { text: v.reply, byClaude: true, expr: v.expr, remember: v.remember }; }
      return { text: gist, byClaude: false };
    } catch (e) {
      if ((e as { code?: string }).code === "not_granted") refused = true;
      return { text: gist, byClaude: false };
    }
  }
  const prompt = `${personaText(p)}\n\n${RULES}\n\nこれまでの会話:\n${historyText(history, p) || "(はじめて言葉を交わす)"}\n\n${p.ruler}がいま言った言葉:${said}\n\n(参考:この人物のいまの気持ちの向きは、たとえば「${gist}」のような感じ。そのまま写さず、${p.ruler}の言葉にきちんと応じること)\n\n${p.name}の返事だけを書く:`;
  try {
    const r = await s(prompt, { modelTier: "quick", cache: false, onText: onText ? ({ text }: { text: string }) => onText(clean(text)) : undefined });
    const t = clean(r.text);
    return t ? { text: t, byClaude: true } : { text: gist, byClaude: false };
  } catch (e) {
    if ((e as { code?: string }).code === "not_granted") refused = true;
    return { text: gist, byClaude: false };
  }
}

/** 言葉の手がかり:2文字ずつの組の重なり + よく使う言いかえ */
const SYN: Record<string, string[]> = {
  later: ["いまは", "今は", "また今度", "見送", "やめ", "まだ", "あとで", "後で", "急が", "考え", "調べ"],
  ask: ["迎え", "来て", "一緒", "いっしょ", "そばに", "側に", "宮へ", "後宮", "妃に", "来ないか", "来てくれ", "その町", "見てみたい"],
  ok: ["思い出", "覚えて", "昔", "婚礼", "灯り"],
  defend: ["やめろ", "黙れ", "許さ", "皆の前", "かば", "無礼", "口を慎め"],
  comfort: ["大丈夫", "気にする", "気にしな", "あとで", "二人", "慰め", "泣か", "ここにいろ", "安心"],
  ignore: ["放って", "聞き流", "いい", "構わ", "相手にしな"],
  joy: ["嬉しい", "うれしい", "めでた", "ありがとう", "よかった", "喜"],
  near: ["顔を寄せ", "近づ", "目を閉", "寄せ"],
  beautiful: ["綺麗", "きれい", "美しい", "海の色", "素敵"],
  // Version 88:街の場面の手がかり
  dance: ["踊", "回", "一緒に"], wine: ["酒", "おご", "奢", "一杯"], buy: ["買"], haggle: ["値切", "安く", "まけて"], trust: ["信じ", "任せ", "本物"],
  listen: ["聞", "聴", "続け"], hand: ["手を", "握"], hold: ["抱", "肩"], embrace: ["抱"], stay: ["また来", "会いに", "帰らない"], praise: ["上手", "うまい", "見事"],
  help: ["手伝", "助け", "力に"], row: ["櫂", "こぐ", "漕"], carry: ["運", "背負"], feed: ["食べ", "饅頭", "分け"], stop: ["やめ", "止め", "離せ", "放せ"],
  float: ["流", "願"], watch: ["眺", "見て"], keep: ["秘密", "言わない", "守る"], respect: ["美しい", "誇り", "見事"], find: ["探", "弦"], take: ["受け取", "もらう"],
  laugh: ["大丈夫", "気にしない", "いい香り"], yield: ["どうぞ", "譲", "先に"], debate: ["どの章", "好きか"], thank: ["ありがとう", "感謝", "払"], smell: ["香り", "かぐ", "手首"],
  honest: ["分からない", "わからない", "胸が", "正直"], quiet: ["黙", "眺め"], pick: ["摘", "花を"], pretty: ["似合", "いい名"], rest: ["休"], answer: ["灯"],
  sing: ["歌", "聞いていたい"], me: ["俺のため", "わたしのため", "僕のため"], join: ["手を取", "焚き火"], full: ["満ち"],
  serious: ["本気"], lose: ["負け"], promise: ["安全", "約束", "きっと"],
  same: ["同じ", "診て"], words: ["贈って", "俺に"], give: ["交換", "帯"], plain: ["素朴", "簡単"], court: ["宮廷", "きらびやか"], pass: ["遠慮", "下手"],
  pay: ["払", "かわりに"], reveal: ["捕らえ", "裁"],
  donate: ["寄進", "納め"], talk: ["話", "やむまで"], coat: ["上着", "肩にかけ", "濡れ"],
};

function grams(s: string): Set<string> {
  const t = s.replace(/[\s「」『』、。!?!?…・(())]/g, "");
  const g = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2));
  return g;
}

/** 手元での判断:いちばん近い答え(手がかりが無ければ null) */
export function guessLocal(said: string, options: ChatOption[]): string | null {
  const sg = grams(said);
  let best: string | null = null;
  let bestScore = 0;
  for (const o of options) {
    let score = 0;
    for (const g of grams(o.label)) if (sg.has(g)) score += 1;
    for (const w of SYN[o.id] ?? []) if (said.includes(w)) score += 2;
    // 名前(「〜」と名づける)は、その名が入っていれば決まり
    const nm = o.label.match(/「(.+?)」と名づける/)?.[1];
    if (nm && said.includes(nm)) score += 10;
    if (score > bestScore) {
      bestScore = score;
      best = o.id;
    }
  }
  return best;
}

/** 場面の答え選び:打ちこんだ言葉に、いちばん近い答えを選ぶ */
export async function interpret(p: Persona, scene: string, said: string, options: ChatOption[]): Promise<{ id: string | null; byClaude: boolean }> {
  const local = guessLocal(said, options);
  const s = await getSample();
  if (!s?.json) return { id: local, byClaude: false };
  const list = options.map((o) => `- ${o.id}: ${o.label}`).join("\n");
  const prompt = `ゲームの場面で、プレイヤー(${p.ruler})が自由に打ちこんだ言葉が、次の答えのどれにいちばん近い意味かを選んでください。\n場面:${scene}\n相手:${p.name}\n\n答えの一覧:\n${list}\n\nプレイヤーの言葉:${said}\n\nJSON だけで答える:{"id": "一覧のid", "sure": 0〜1の数}。どれにも当てはまらなければ {"id": null, "sure": 0}`;
  try {
    const r = (await s.json(prompt, { modelTier: "quick", cache: false })) as { id?: string | null; sure?: number };
    const id = r && typeof r.id === "string" && options.some((o) => o.id === r.id) ? r.id : null;
    return { id: id ?? local, byClaude: !!id };
  } catch (e) {
    if ((e as { code?: string }).code === "not_granted") refused = true;
    return { id: local, byClaude: false };
  }
}

/** 入力の欄(文字を打って「伝える」)。Enter でも送れる(日本語の変換中は送らない) */
export function sayBox(placeholder: string, onSend: (text: string) => Promise<void> | void): HTMLElement {
  const f = document.createElement("form");
  f.className = "ph-say";
  const t = document.createElement("textarea");
  t.rows = 2;
  t.maxLength = 200;
  t.placeholder = placeholder;
  t.setAttribute("aria-label", "話す言葉");
  const b = document.createElement("button");
  b.type = "submit";
  b.textContent = "伝える";
  f.append(t, b);
  let busy = false;
  const send = async (): Promise<void> => {
    const v = t.value.trim();
    if (!v || busy) return;
    busy = true;
    t.disabled = b.disabled = true;
    try {
      await onSend(v);
      t.value = "";
    } finally {
      busy = false;
      if (t.isConnected) {
        t.disabled = b.disabled = false;
        t.focus();
      }
    }
  };
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    void send();
  });
  t.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void send();
    }
  });
  return f;
}

/**
 * 場面の選択肢を、文字の入力に置きかえる。
 * 前の選択肢のボタンは、画面からは隠すが、残す(結果の処理は前と同じものを使う。数値は変えない)。
 * 打ちこんだ言葉にいちばん近い答えのボタンを押したのと同じことをし、そのあと相手の返事を自然な言葉にする。
 */
export function chatifyChoices(opts: {
  wrap: HTMLElement;
  acts: HTMLElement;
  persona: Persona;
  scene: string;
  /** 押したあとの返事の行(場面によって置き場所が違う) */
  replyLine: () => HTMLElement | null;
  word?: (s: string) => string;
}): void {
  const { wrap, acts, persona: p } = opts;
  const word = opts.word ?? ((s: string) => s);
  const buttons = [...acts.querySelectorAll<HTMLButtonElement>("button[data-choice]")];
  const usable = buttons.filter((b) => !b.disabled);
  if (!usable.length) return;
  for (const b of buttons) b.hidden = true;
  const options: ChatOption[] = usable.map((b) => ({ id: b.dataset.choice!, label: b.textContent ?? "" }));
  let misses = 0;
  const note = document.createElement("p");
  note.className = "ph-sub ph-say-note";
  note.textContent = `${p.name}に、あなたの言葉で伝えてください。`;
  const box = sayBox(`例:${options[0].label.replace(/^「|」$/g, "")}`, async (said) => {
    const you = document.createElement("p");
    you.className = "ph-you";
    you.textContent = `${p.ruler}「${said}」`;
    wrap.insertBefore(you, note);
    note.textContent = "……";
    const { id } = await interpret(p, opts.scene, said, options);
    let b = id ? usable.find((x) => x.dataset.choice === id) : undefined;
    // 二度続けて意味が取れなかったときは、いちばん穏当な答え(はじめの答え)として受け取る(手元で遊ぶとき、先へ進めるように)
    if (!b && misses >= 1) b = usable[0];
    if (!b) misses++;
    if (!b) {
      note.textContent = word(`${p.name}は、言葉の意味をはかりかねているようです。もう少しはっきり言ってみてください。次も分からなければ、いちばん穏当な答えとして受け取ります(手がかり:${options.map((o) => o.label).join(" / ")})`);
      return;
    }
    note.remove();
    box.remove();
    b.click();
    const line = opts.replyLine();
    if (!line) return;
    const gist = (line.textContent ?? "").replace(/^「|」$/g, "");
    const youLine = document.createElement("p");
    youLine.className = "ph-you";
    youLine.textContent = `${p.ruler}「${said}」`;
    line.before(youLine);
    if (!gist) return;
    const r = await chatReply(p, [], said, gist, (t) => (line.textContent = `「${word(t)}」`));
    line.textContent = `「${word(r.text)}」`;
    if (r.byClaude) line.dataset.claude = "1";
  });
  acts.before(note, box);
}

// 試験用の入口(自動の試験から、Claude の代わりの関数を差しこむ。遊ぶ人には関係ない)
(window as unknown as { __gokoChatTest?: unknown }).__gokoChatTest = { setChatSampleForTest, guessLocal };
