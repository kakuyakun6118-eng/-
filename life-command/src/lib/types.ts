// 個人データはここにも他のソースにも書かない。目標名や金額はすべて
// 「初期データファイル」または画面入力から入る。

export type DateKey = string; // YYYY-MM-DD(日本時間の暦日)
export type MonthKey = string; // YYYY-MM

export type Priority = "high" | "mid" | "low";

export interface Repeat {
  unit: "day" | "week" | "month";
  every: number;
  /** unit=week: 0(日)〜6(土)。空なら曜日未設定で、予定は生成されない。 */
  days?: number[];
  /** unit=month: 1〜31。0 は月末。 */
  monthDay?: number;
  until?: DateKey;
}

export interface Postpone {
  at: DateKey;
  from: DateKey | null;
  to: DateKey | null;
  reason: string;
}

export interface Todo {
  id: string;
  title: string;
  goalId: string | null;
  stageId: string | null;
  detail: string;
  priority: Priority;
  due: DateKey | null;
  minutes: number | null;
  /** 実行予定。start が null なら「時間未定」。カレンダーはこれを直接表示する。 */
  plan: { date: DateKey; start: string | null } | null;
  repeat: Repeat | null;
  memo: string;
  done: boolean;
  doneAt: DateKey | null;
  createdAt: DateKey;
  postpones: Postpone[];
  /** 繰り返しToDoを完了したときに作られた次回分。完了取り消し時に使う。 */
  spawnedId?: string | null;
}

export type EventCategory =
  | "work" | "life" | "family" | "study" | "training" | "estate" | "business" | "money" | "review" | "other";

export interface CalEvent {
  id: string;
  title: string;
  date: DateKey; // 繰り返しの場合は開始日
  start: string | null;
  end: string | null; // start より前なら翌日まで
  category: EventCategory;
  goalId: string | null;
  memo: string;
  repeat: Repeat | null;
  skip: DateKey[];
  /** 曜日・時間を本人が決めるまでの下書き */
  needsSetup?: boolean;
  /** 週に何回行う想定か(下書きの案内用) */
  timesPerWeek?: number;
}

export type GoalKind = "must" | "stretch";
export type ModuleType = "none" | "property" | "study" | "training" | "assets";

export interface Field {
  id: string;
  label: string;
  type: "text" | "yen" | "date" | "percent" | "long";
  value: string;
}

export interface Goal {
  id: string;
  kind: GoalKind;
  title: string;
  description: string;
  criteria: string;
  start: DateKey;
  deadline: DateKey | null;
  provisional: boolean;
  category: EventCategory;
  module: ModuleType;
  /** module=assets の目標額 */
  targetAmount: number | null;
  /** module=study の資格ID */
  certId: string | null;
  /** 停滞・期限超過の警告やToDo達成率に含めない(本人だけで決められない目標) */
  gentle: boolean;
  stages: { id: string; title: string }[];
  fields: Field[];
  refs: { id: string; title: string; body: string }[];
  memo: string;
  /** 本人による進捗の上書き(%)。null なら行動の完了率を表示 */
  manualProgress: number | null;
  /** 成果の本人確認 */
  confirmed: { date: DateKey; note: string } | null;
  touchedAt: DateKey;
  achievements: { id: string; date: DateKey; text: string }[];
}

export type RewardStatus = "wish" | "planned" | "booked" | "done";
export interface Reward {
  id: string;
  title: string;
  budget: number | null;
  timing: string;
  goalIds: string[];
  condition: string;
  status: RewardStatus;
  medical: boolean;
  memo: string;
}

export interface RoadmapItem {
  id: string;
  title: string;
  from: number; // 1-12
  to: number;
  goalId: string | null;
  provisional: boolean;
  done: boolean;
}

export interface Cert {
  id: string;
  name: string;
  method: string;
  startDate: DateKey | null;
  examDate: DateKey | null;
  applyDeadline: DateKey | null;
  targetMonth: MonthKey | null;
  targetDate: DateKey | null;
  targetHours: number | null;
  weak: string;
  result: "pass" | "fail" | null;
  resultDate: DateKey | null;
  materials: { id: string; name: string; kind: "video" | "book" | "past" | "other"; url: string; progress: number }[];
  scores: { id: string; date: DateKey; kind: "past" | "mock"; label: string; correct: number; total: number }[];
  memo: string;
}
export interface StudyLog { id: string; certId: string; date: DateKey; minutes: number; memo: string }

export interface SetRow { exercise: string; weight: number; reps: number; sets: number }
export interface Workout { id: string; date: DateKey; kind: string; rows: SetRow[]; memo: string }
export interface WorkoutTemplate { id: string; name: string; kind: string; rows: SetRow[] }
export interface Training {
  weeklyTarget: number;
  lifts: { exercise: string; weight: number; reps: number | null }[];
  templates: WorkoutTemplate[];
  plans: { id: string; from: MonthKey; to: MonthKey; text: string }[];
  /** 「毎週続けられたか」の年間確認は本人が行う */
  habitConfirmed: boolean;
}

export type AssetClass = "jp" | "us" | "fund" | "sweep" | "employer" | "estate" | "cash" | "other";
export interface AssetItem {
  id: string;
  name: string;
  cls: AssetClass;
  value: number;
  /** null = 不明。計算では合計に含めず「不明」と表示する */
  pnl: number | null;
  asOf: DateKey | null;
  note: string;
  /** この資産の額に別の資産の残高が含まれているか(二重計上防止) */
  overlap?: { itemId: string; state: "unknown" | "included" | "separate" };
}
export interface Holding {
  id: string;
  assetId: string;
  name: string;
  code: string;
  qty: number | null;
  cost: number | null; // 取得単価
  price: number | null;
  value: number | null;
  costTotal: number | null;
  costDerived?: boolean;
  account: string;
  asOf: DateKey | null;
  note: string;
}
export interface Snapshot { month: MonthKey; date: DateKey; total: number; provisional: boolean }

export interface Property {
  location: string;
  owner: string;
  clearance: number; // 家財整理の進捗 %
  budget: number | null;
  workStart: DateKey | null;
  workEnd: DateKey | null;
  targetRent: number | null;
  askRent: number | null;
  contractRent: number | null;
  rentStart: DateKey | null;
  occupancy: "preparing" | "recruiting" | "contracted" | "occupied" | "vacant";
  incomeOwner: string; // 収益の帰属
  estimates: { id: string; vendor: string; amount: number | null; days: number | null; content: string; chosen: boolean; memo: string }[];
  costs: { id: string; date: DateKey; name: string; amount: number }[];
  monthlyCosts: { id: string; name: string; amount: number }[];
  photos: { id: string; caption: string; date: DateKey }[];
  memo: string;
}

export interface DayRecord { top: string[]; note: string; closed: boolean; reasons: Record<string, string> }
export interface WeekRecord { note: string; date: DateKey }

export interface Settings {
  mode: "dark" | "light";
  staleDays: number;
  /** 空き時間の提案に使ってよい時間帯 */
  weekdayFrom: string; weekdayTo: string; weekendFrom: string; weekendTo: string;
  /** 1日に配置するToDoの上限(分) */
  dailyLimit: number;
}

export interface AppState {
  schema: 1;
  theme: string;
  year: number;
  settings: Settings;
  goals: Goal[];
  todos: Todo[];
  events: CalEvent[];
  rewards: Reward[];
  roadmap: RoadmapItem[];
  focus: Record<MonthKey, string[]>; // 月 → 重点目標のID
  certs: Cert[];
  studyLogs: StudyLog[];
  training: Training;
  workouts: Workout[];
  assets: AssetItem[];
  holdings: Holding[];
  snapshots: Snapshot[];
  property: Property;
  days: Record<DateKey, DayRecord>;
  weeks: Record<DateKey, WeekRecord>; // 週の月曜
  months: Record<MonthKey, { note: string; date: DateKey }>;
  /** 旧アプリのJSON。中身は変換せずそのまま保管する */
  archives: { id: string; name: string; date: DateKey; raw: string }[];
}
