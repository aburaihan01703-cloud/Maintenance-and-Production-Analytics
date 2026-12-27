/**
 * Aggregated analytics for the Overall Dashboard.
 * Pure function of the plan, the calendar and the stored runtime state.
 */
import { plan, taskById, CADENCE_ORDER } from './plan.js';
import { buildCalendarEvents } from './calendar.js';
import { localDateString, validateDate } from './store.js';

function daysBetween(fromYmd, toYmd) {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function buildOverview({ store, date, now = () => new Date() }) {
  const today = validateDate(date || localDateString(now()));
  const planYear = plan.meta.planYear;
  const events = buildCalendarEvents(planYear);
  const allLog = store.listLog(); // newest first
  const passes = allLog.filter((e) => e.result === 'Pass');

  // Task IDs with a Pass entry, grouped by date, to test calendar-window coverage.
  const passDatesByTask = new Map();
  for (const e of passes) {
    if (!passDatesByTask.has(e.taskId)) passDatesByTask.set(e.taskId, new Set());
    passDatesByTask.get(e.taskId).add(e.date);
  }
  const windowCovered = (ev) =>
    ev.ids.every((id) => {
      const dates = passDatesByTask.get(id);
      if (!dates) return false;
      for (const d of dates) if (d >= ev.startDate && d <= ev.endDate) return true;
      return false;
    });

  const calByCadence = new Map(
    CADENCE_ORDER.filter((c) => plan.cadences[c].calendar).map((c) => [c, { cadence: c, total: 0, covered: 0, overdue: 0, upcoming: 0 }]),
  );
  let covered = 0;
  let overdue = 0;
  let upcoming = 0;
  let dueToday = 0;

  const annotated = events.map((ev) => {
    const isCovered = windowCovered(ev);
    let status;
    if (isCovered) status = 'covered';
    else if (ev.endDate < today) status = 'overdue';
    else status = 'upcoming';
    if (isCovered) covered++;
    else if (status === 'overdue') overdue++;
    else upcoming++;
    if (status === 'upcoming' && ev.startDate <= today && ev.endDate >= today) dueToday++;

    const bucket = calByCadence.get(ev.cadence);
    if (bucket) {
      bucket.total++;
      bucket[status]++;
    }
    const daysUntil = Math.max(0, daysBetween(today, ev.startDate));
    return { ...ev, status, daysUntil };
  });

  const due = covered + overdue;
  const completionPct = due > 0 ? Math.round((covered / due) * 100) : null;
  const next = annotated
    .filter((e) => e.status === 'upcoming')
    .slice(0, 5)
    .map((e) => ({
      key: e.key, cadence: e.cadence, startDate: e.startDate, endDate: e.endDate, day: e.day,
      startTime: e.startTime, endTime: e.endTime, days: e.days, title: e.title, effort: e.effort,
      idsText: e.idsText, lead: e.lead, daysUntil: e.daysUntil, inProgress: e.startDate <= today && e.endDate >= today,
    }));

  // Daily checking trend (last 14 days ending today).
  const last14 = store.getHistory(today, 14);
  const active14 = last14.filter((d) => d.active);
  const avgPct14 = active14.length ? Math.round(active14.reduce((sum, d) => sum + d.pct, 0) / active14.length) : null;
  const fullDays14 = active14.filter((d) => d.pct === 100).length;

  // Today's routine status.
  const day = store.getDay(today);

  // Log statistics.
  const logStats = {
    total: allLog.length,
    pass: passes.length,
    followUp: allLog.filter((e) => e.result === 'Follow-up').length,
    fail: allLog.filter((e) => e.result === 'Fail').length,
    notApplicable: allLog.filter((e) => e.result === 'Not applicable').length,
    followUps: allLog.filter((e) => typeof e.followUpIssue === 'string' && e.followUpIssue.trim() !== '').length,
    minutes: allLog.reduce((sum, e) => sum + (Number(e.minutes) || 0), 0),
    entriesThisYear: allLog.filter((e) => typeof e.date === 'string' && e.date.startsWith(`${planYear}-`)).length,
    minutesThisYear: allLog.filter((e) => typeof e.date === 'string' && e.date.startsWith(`${planYear}-`)).reduce((sum, e) => sum + (Number(e.minutes) || 0), 0),
    recent: allLog.slice(0, 6).map((e) => ({ ...e, taskTitle: taskById.get(e.taskId)?.title || e.taskId })),
  };

  const doneTaskIds = new Set(passes.map((e) => e.taskId));
  const countByCadence = new Map(CADENCE_ORDER.map((c) => [c, { cadence: c, tasks: 0, done: 0, entries: 0, passEntries: 0 }]));
  for (const t of plan.tasks) {
    const row = countByCadence.get(t.cadence);
    row.tasks++;
    if (doneTaskIds.has(t.id)) row.done++;
  }
  for (const e of allLog) {
    const row = countByCadence.get(e.cadence);
    if (!row) continue;
    row.entries++;
    if (e.result === 'Pass') row.passEntries++;
  }

  const effort = {
    annualHours: plan.totals.annualHours,
    annualHoursRounded: plan.totals.annualHoursRounded,
    perMonthHours: plan.totals.perMonthHours,
    perWeekHours: plan.totals.perWeekHours,
    cadence: plan.cadenceSummary.map((c) => ({
      cadence: c.cadence, tasks: c.tasks, minutesPerCycle: c.minutesPerCycle, occurrences: c.occurrences,
      annualHours: c.annualHours, annualHoursRounded: c.annualHoursRounded, calendar: c.calendar,
      doneTasks: countByCadence.get(c.cadence).done,
    })),
  };

  return {
    generatedAt: now().toISOString(),
    today,
    planYear,
    plan: {
      tasks: plan.totals.tasks,
      windows: plan.totals.calendarWindows,
      annualHours: plan.totals.annualHours,
      annualHoursRounded: plan.totals.annualHoursRounded,
      perMonthHours: plan.totals.perMonthHours,
      perWeekHours: plan.totals.perWeekHours,
      quickChecks: plan.quickChecks.length,
    },
    todayStatus: {
      dailyMaintenance: {
        done: day.daily.done, total: day.daily.total, pct: day.daily.pct,
        plannedMinutes: day.daily.plannedMinutes, recordedMinutes: day.daily.recordedMinutes,
      },
      dailyChecking: { done: day.checks.done, total: day.checks.total, pct: day.checks.pct },
    },
    calendar: {
      year: planYear,
      total: events.length,
      covered,
      overdue,
      due,
      upcoming,
      dueToday,
      completionPct,
      byCadence: [...calByCadence.values()],
      next,
    },
    checks: {
      last14,
      activeDays14: active14.length,
      avgPct14,
      fullDays14,
      todayPct: day.checks.pct,
    },
    log: logStats,
    tasks: {
      withPass: doneTaskIds.size,
      total: plan.totals.tasks,
      byCadence: [...countByCadence.values()],
    },
    effort,
    risks: { total: plan.risks.length, high: plan.riskCounts.High, medium: plan.riskCounts.Medium, low: plan.riskCounts.Low },
  };
}
