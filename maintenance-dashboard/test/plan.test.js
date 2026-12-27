import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, taskById, quickCheckById, quickChecks, CADENCE_ORDER, CHECK_RESULTS } from '../src/plan.js';
import { quickDailyCard } from '../../maintenance/data/plan-data.mjs';

test('plan has 29 unique tasks across the six cadences', () => {
  assert.equal(plan.tasks.length, 29);
  assert.deepEqual([...CADENCE_ORDER], ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual']);
  assert.equal(new Set(plan.tasks.map((t) => t.id)).size, 29);
  assert.equal(taskById.size, 29);
  for (const cadence of CADENCE_ORDER) {
    assert.ok(plan.tasks.some((t) => t.cadence === cadence), `no tasks for ${cadence}`);
  }
  for (const task of plan.tasks) {
    assert.ok(task.title && task.procedure && task.owner && task.evidence, `${task.id} missing fields`);
    assert.ok(task.minutes > 0, `${task.id} minutes`);
  }
});

test('cadence summary matches the maintenance-pack baseline', () => {
  const expected = {
    Daily: { tasks: 3, minutesPerCycle: 10, occurrences: 250, annualHoursRounded: 41.7, calendar: false },
    Weekly: { tasks: 4, minutesPerCycle: 50, occurrences: 52, annualHoursRounded: 43.3, calendar: true },
    Monthly: { tasks: 7, minutesPerCycle: 220, occurrences: 12, annualHoursRounded: 44.0, calendar: true },
    Quarterly: { tasks: 7, minutesPerCycle: 435, occurrences: 4, annualHoursRounded: 29.0, calendar: true },
    Semiannual: { tasks: 3, minutesPerCycle: 420, occurrences: 2, annualHoursRounded: 14.0, calendar: true },
    Annual: { tasks: 5, minutesPerCycle: 780, occurrences: 1, annualHoursRounded: 13.0, calendar: true },
  };
  assert.equal(plan.cadenceSummary.length, 6);
  for (const row of plan.cadenceSummary) {
    const exp = expected[row.cadence];
    assert.equal(row.tasks, exp.tasks, `${row.cadence} tasks`);
    assert.equal(row.minutesPerCycle, exp.minutesPerCycle, `${row.cadence} minutesPerCycle`);
    assert.equal(row.occurrences, exp.occurrences, `${row.cadence} occurrences`);
    assert.equal(row.annualHoursRounded, exp.annualHoursRounded, `${row.cadence} annualHours`);
    assert.equal(row.calendar, exp.calendar, `${row.cadence} calendar flag`);
  }
  assert.equal(plan.totals.tasks, 29);
  assert.equal(plan.totals.annualHoursRounded, 185.0);
  assert.equal(plan.totals.perMonthHours, 15.4);
  assert.equal(plan.totals.perWeekHours, 3.6);
  assert.equal(plan.totals.calendarWindows, 71);
});

test('daily tasks and quick-check card are derived from the plan', () => {
  assert.deepEqual(plan.dailyTasks.map((t) => t.id), ['PM-D-01', 'PM-D-02', 'PM-D-03']);
  assert.equal(plan.quickChecks.length, 6);
  assert.equal(quickChecks.length, 6);
  assert.equal(quickCheckById.size, 6);
  assert.equal(plan.quickDailyCard.length, quickDailyCard.length);
  plan.quickChecks.forEach((check, i) => {
    assert.equal(check.id, `QC-0${i + 1}`);
    assert.equal(check.text, quickDailyCard[i]);
    assert.ok(check.title.length > 3);
    assert.equal(quickCheckById.get(check.id), check);
  });
  assert.ok(CHECK_RESULTS.includes('Pass'));
  assert.ok(CHECK_RESULTS.includes('Follow-up'));
  assert.ok(plan.results.includes('Fail'));
});

test('registers are exposed for the dashboard', () => {
  assert.equal(plan.roles.length, 6);
  assert.equal(plan.assets.length, 15);
  assert.equal(plan.wbs.length, 11);
  assert.equal(plan.raci.length, 9);
  assert.equal(plan.sla.length, 4);
  assert.equal(plan.patchSla.length, 5);
  assert.equal(plan.risks.length, 12);
  assert.equal(plan.kpis.length, 10);
  assert.equal(plan.labels.length, 12);
  assert.deepEqual(plan.riskCounts, { High: 8, Medium: 3, Low: 1 });
  assert.equal(plan.meta.planYear, 2027);
});
