/** 0.2.0: the fixes and changes from the first real workdays, driven through the real app. */
export default async function ({ page, api, base, step, shot }) {
  const projects = await api('/api/projects');
  const dm = projects.find((p) => p.name === 'DM Blog');

  // ── 1 · estimate without typing ──
  await page.goto(base + '/projects');
  await step('new project: pick an estimate with a button, nudge it with +', async () => {
    await page.getByRole('button', { name: /New project/ }).first().click();
    const dlg = page.getByRole('dialog', { name: 'New project' });
    await dlg.getByLabel('Name', { exact: true }).fill('DM Blog - Fix Image');
    await dlg.getByRole('button', { name: '1h 30m', exact: true }).click();
    await dlg.getByRole('button', { name: '15 minutes more' }).click();
    const value = await dlg.getByLabel('Estimate', { exact: true }).inputValue();
    if (value !== '1h 45m') throw new Error('estimate field shows ' + value);
    await shot('v020-estimate');
    await dlg.getByRole('button', { name: 'Create project' }).click();
    await page.waitForTimeout(800);
    const p = (await api('/api/projects')).find((x) => x.name === 'DM Blog - Fix Image');
    if (!p) throw new Error('project not created');
    const detail = await api(`/api/projects/${p.id}`);
    if (detail.estimateMinutes !== 105) throw new Error('estimate saved as ' + detail.estimateMinutes);
  });

  // ── 3 · add a task: Add / Discard / Draft ──
  await page.goto(base + `/projects/${dm.id}`);
  await step('adding a task has Add and Discard; leaving it keeps a greyed draft, also after a reload', async () => {
    const box = page.getByLabel('New task');
    await box.fill('Generate and finalise the image concept');
    await page.getByRole('button', { name: 'Discard task' }).waitFor();
    await page.getByRole('heading', { name: 'DM Blog' }).first().click(); // click away
    await page.getByText('Draft', { exact: true }).waitFor({ timeout: 3000 });
    await page.reload();
    if ((await page.getByLabel('New task').inputValue()) !== 'Generate and finalise the image concept') throw new Error('draft lost after reload');
    await page.getByText('Draft', { exact: true }).waitFor();
    await shot('v020-draft');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Generate and finalise the image concept', exact: true }).waitFor({ timeout: 5000 });
    await page.getByLabel('New task').fill('Throw this away');
    await page.getByRole('button', { name: 'Discard task' }).click();
    if ((await page.getByLabel('New task').inputValue()) !== '') throw new Error('discard did not clear');
  });

  // ── 2 · focus suggestions by main task ──
  const main = (await api('/api/tasks', 'POST', { projectId: dm.id, name: 'Image concept', planBucket: 'this_week' }));
  const sub1 = await api('/api/tasks', 'POST', { projectId: dm.id, parentId: main.id, name: 'Moodboard' });
  await api('/api/tasks', 'POST', { projectId: dm.id, parentId: main.id, name: 'Three sketches' });
  await page.goto(base + '/');
  await step('Start Workday: suggestions show the main task; its subtasks are in a dropdown', async () => {
    await page.getByRole('button', { name: 'Start Workday' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Start Workday' });
    await dlg.getByRole('button', { name: 'Next' }).click();
    const week = dlg.getByRole('region', { name: 'From This Week' });
    await week.getByText('Image concept', { exact: true }).waitFor({ timeout: 5000 });
    await dlg.getByRole('button', { name: 'Show backlog tasks too' }).click();
    const backlog = dlg.getByRole('region', { name: 'From Backlog' });
    if (await backlog.getByText('Moodboard', { exact: true }).count()) throw new Error('subtask listed on its own in the backlog');
    await week.getByRole('button', { name: 'Show subtasks of Image concept' }).click();
    await week.getByRole('group', { name: 'Subtasks of Image concept' }).getByRole('button', { name: 'Add Moodboard to focus' }).click();
    await dlg.getByRole('list', { name: "Today's focus" }).getByText('Moodboard').waitFor();
    await shot('v020-focus');
    await dlg.getByRole('button', { name: 'Next' }).click();
    await dlg.getByRole('button', { name: 'Save and write message' }).click();
    await dlg.getByLabel('Morning message').waitFor({ timeout: 5000 });
    const today = (await api('/api/plan/today')).map((t) => t.id);
    if (!today.includes(sub1.id)) throw new Error('subtask not saved to Today');
    await dlg.getByRole('button', { name: 'Start working' }).click();
  });

  // ── 5 · pause shows Paused; resume carries on from today's total ──
  await step('pausing shows a Paused card with Resume, not "Nothing running"', async () => {
    await api('/api/timer/start', 'POST', { projectId: dm.id, taskId: sub1.id });
    await page.reload();
    await page.getByRole('region', { name: 'Active timer' }).getByText('Running').waitFor({ timeout: 5000 });
    await page.waitForTimeout(2200);
    await page.getByRole('region', { name: 'Active timer' }).getByRole('button', { name: 'Pause' }).click();
    const card = page.getByRole('region', { name: 'Active timer' });
    await card.getByText(/Paused at/).waitFor({ timeout: 5000 });
    if (await page.getByText('Nothing running').count()) throw new Error('still says Nothing running');
    await shot('v020-paused');
    await card.getByRole('button', { name: 'Resume' }).click();
    await card.getByText('Running').waitFor({ timeout: 5000 });
    const t = await api('/api/timer');
    if (!(t.runningContext.todayPriorMs >= 2000)) throw new Error('today total not carried: ' + t.runningContext.todayPriorMs);
    const shown = await card.locator('.num').filter({ hasText: /^\d\d:\d\d:\d\d$/ }).first().textContent();
    if (shown === '00:00:00') throw new Error('timer restarted from zero');
  });

  // ── 6 · break menu, message, cancel ──
  await step('Break menu: short break, choose length then reason, start and copy the message', async () => {
    await page.getByRole('button', { name: 'Take a break' }).click();
    const dlg = page.getByRole('dialog', { name: 'Take a break' });
    await dlg.getByRole('button', { name: /Short break/ }).click();
    await dlg.getByRole('button', { name: '15m', exact: true }).click();
    await dlg.getByRole('button', { name: 'Next' }).click();
    await dlg.getByLabel('Unavailable for 15 mins', { exact: true }).check();
    await shot('v020-break-reason');
    await dlg.getByRole('button', { name: 'Start and copy message' }).click();
    await page.getByRole('dialog', { name: 'Enjoy your break' }).getByText('Unavailable for 15 mins').waitFor({ timeout: 5000 });
    const saved = (await api('/api/reports?type=break_start'))[0];
    if (saved?.finalText !== 'Unavailable for 15 mins') throw new Error('break message not saved');
    await page.getByRole('dialog', { name: 'Enjoy your break' }).getByRole('button', { name: 'Close' }).click();
  });

  await step('during the break: +5m extends it; Cancel break removes it and the timer carries on', async () => {
    const before = (await api('/api/timer')).breakPlannedEnd;
    await page.getByRole('button', { name: 'Extend the break by 5 minutes' }).click();
    await page.waitForTimeout(600);
    const after = (await api('/api/timer')).breakPlannedEnd;
    if (after - before !== 5 * 60e3) throw new Error('extended by ' + (after - before));
    const runningBefore = (await api('/api/timer')).lastStopped.id;
    await shot('v020-on-break');
    await page.getByRole('button', { name: /Cancel break/ }).click();
    await page.waitForTimeout(800);
    const t = await api('/api/timer');
    if (t.break) throw new Error('break still running');
    if (t.running?.id !== runningBefore) throw new Error('paused work did not carry on as the same entry');
  });

  // ── 4 + 7 · End Workday: buttons, balance, leave early, editable lists ──
  await step('End Workday: short-day banner, what you worked on is listed, leave early with a reason, the note follows', async () => {
    await page.getByRole('button', { name: 'End Workday' }).first().click();
    const end = page.getByRole('dialog', { name: 'End Workday' });
    await end.getByLabel('Stop it at check-out').check();
    await end.getByRole('button', { name: 'Next' }).click();
    await end.getByRole('button', { name: 'Now' }).click();
    await end.getByText(/short today/).waitFor({ timeout: 5000 });
    await end.getByRole('region', { name: 'Still in progress' }).getByText('Moodboard').waitFor({ timeout: 5000 });
    await end.getByLabel('I’m leaving early and will make up the time').check();
    await end.getByRole('button', { name: '1h', exact: true }).click();
    await end.getByRole('button', { name: 'Tonight' }).click();
    await end.getByLabel('Reason (optional)').fill('doctor’s appointment');
    await end.getByRole('button', { name: 'Fever', exact: true }).waitFor();
    await shot('v020-end-review', { fullPage: true });
    await end.getByRole('button', { name: 'Next' }).click();
    await page.waitForFunction(
      () => (document.querySelector('#report-text')?.value ?? '').split('\n')[0] === '**Ending my day** (Leaving early due to doctor’s appointment, will cover 1 hr tonight.)',
      null,
      { timeout: 5000 },
    );
    await end.getByRole('button', { name: /^End workday at / }).click();
    await end.waitFor({ state: 'hidden', timeout: 5000 });
    const owed = await api('/api/makeup');
    if (owed.owedMinutes !== 60) throw new Error('make-up not saved: ' + JSON.stringify(owed));
    await page.getByRole('region', { name: 'Time to make up' }).waitFor({ timeout: 5000 });
    await page.getByRole('region', { name: 'Time to make up' }).getByRole('button', { name: 'Made up' }).click();
    await page.waitForTimeout(800);
    if ((await api('/api/makeup')).owedMinutes !== 0) throw new Error('not ticked off');
  });
}
