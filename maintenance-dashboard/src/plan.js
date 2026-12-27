/**
 * Read-only view of the maintenance pack's single source of truth.
 * Everything shown by the Maintenance Analytics Dashboard is derived from
 * maintenance/data/plan-data.mjs so the web app and the workbook/calendar
 * artifacts can never disagree about tasks, cadences, owners or KPIs.
 */
import {
  meta,
  cadences,
  cadenceTargets,
  roles,
  tasks,
  assets,
  wbs,
  raci,
  sla,
  patchSla,
  risks,
  kpis,
  labels,
  quickDailyCard,
} from '../../maintenance/data/plan-data.mjs';

export const CADENCE_ORDER = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual'];

/** Allowed results for a maintenance log entry (mirrors the workbook dropdown). */
export const CHECK_RESULTS = ['Pass', 'Follow-up', 'Fail', 'Not applicable'];

/** Short headings for the six quickDailyCard lines, used by the Daily Checking page. */
const QUICK_CHECK_TITLES = [
  'IMM-01 health endpoint',
  'IMM-01 live display',
  'OEE health endpoint',
  'OEE data status',
  'Alerts and backups',
  'Escalation rule',
];

export const quickChecks = Object.freeze(
  quickDailyCard.map((text, i) =>
    Object.freeze({
      id: `QC-${String(i + 1).padStart(2, '0')}`,
      title: QUICK_CHECK_TITLES[i] || `Quick check ${i + 1}`,
      text,
    }),
  ),
);

const round1 = (n) => Math.round(n * 10) / 10;

const taskList = Object.freeze(tasks.map((t) => Object.freeze({ ...t })));

const cadenceSummary = Object.freeze(
  CADENCE_ORDER.map((name) => {
    const c = cadences[name];
    const list = taskList.filter((t) => t.cadence === name);
    const minutesPerCycle = list.reduce((sum, t) => sum + t.minutes, 0);
    const annualHours = (minutesPerCycle * c.count) / 60;
    return Object.freeze({
      cadence: name,
      tasks: list.length,
      minutesPerCycle,
      occurrences: c.count,
      countNote: c.countNote,
      window: c.window,
      calendar: Boolean(c.calendar),
      startTime: c.startTime || null,
      endTime: c.endTime || null,
      annualHours,
      annualHoursRounded: round1(annualHours),
    });
  }),
);

const totalAnnualHours = cadenceSummary.reduce((sum, c) => sum + c.annualHours, 0);
const calendarWindows = cadenceSummary.reduce((sum, c) => sum + (c.calendar ? c.occurrences : 0), 0);
const dailyTasks = Object.freeze(taskList.filter((t) => t.cadence === 'Daily'));

const riskCounts = { High: 0, Medium: 0, Low: 0 };
for (const r of risks) riskCounts[r.rating] = (riskCounts[r.rating] || 0) + 1;

const totals = Object.freeze({
  tasks: taskList.length,
  annualHours: totalAnnualHours,
  annualHoursRounded: round1(totalAnnualHours),
  perMonthHours: round1(totalAnnualHours / 12),
  perWeekHours: round1(totalAnnualHours / 52),
  calendarWindows,
});

/** Everything the web UI and API need from the maintenance plan. */
export const plan = Object.freeze({
  meta,
  cadences,
  cadenceTargets,
  roles,
  tasks: taskList,
  assets,
  wbs,
  raci,
  sla,
  patchSla,
  risks,
  kpis,
  labels,
  quickDailyCard,
  quickChecks,
  cadenceSummary,
  dailyTasks,
  totals,
  riskCounts,
  results: CHECK_RESULTS,
});

export const taskById = new Map(taskList.map((t) => [t.id, t]));
export const quickCheckById = new Map(quickChecks.map((c) => [c.id, c]));
