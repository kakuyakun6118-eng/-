import type { AppState } from "./types";

export const emptyState = (): AppState => ({
  schema: 1,
  theme: "",
  year: 2027,
  settings: { mode: "dark", staleDays: 21, weekdayFrom: "19:00", weekdayTo: "22:00", weekendFrom: "10:00", weekendTo: "18:00", dailyLimit: 120 },
  goals: [], todos: [], events: [], rewards: [], roadmap: [], focus: {},
  certs: [], studyLogs: [],
  training: { weeklyTarget: 2, lifts: [], templates: [], plans: [], habitConfirmed: false },
  workouts: [], assets: [], holdings: [], snapshots: [],
  property: {
    location: "", owner: "", clearance: 0, budget: null, workStart: null, workEnd: null, targetRent: null, askRent: null,
    contractRent: null, rentStart: null, occupancy: "preparing", incomeOwner: "", estimates: [], costs: [], monthlyCosts: [], photos: [], memo: "",
  },
  days: {}, weeks: {}, months: {}, archives: [],
});
