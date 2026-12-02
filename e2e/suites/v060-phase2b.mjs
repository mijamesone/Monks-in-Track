/** 0.6.0 (Phase 2, part B): Workday settings and leave, Calendar, focus mode and Pomodoro, idle time. */
export default async function ({ page, api, base, step, shot }) {
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date();
  const later = new Date(today.getFullYear(), today.getMonth(), Math.min(today.getDate() + 1, 28) === today.getDate() ? today.getDate() : Math.min(today.getDate() + 1, 28));
  const leaveDay = iso(new Date(today.getFullYear(), today.getMonth(), 27));

  await step('Settings › Workday: change lunch length, turn sounds off, add leave', async () => {
    await page.goto(base + '/settings');
    await page.getByRole('heading', { name: 'Workday', exact: true }).waitFor({ timeout: 5000 });
    const lunch = page.getByLabel('Lunch length');
    await lunch.fill('45m');
    await lunch.blur();
    await page.getByRole('switch', { name: 'Play reminder sounds' }).click();
    await page.getByLabel('From', { exact: true }).fill(leaveDay);
    await page.getByRole('button', { name: 'Add leave' }).click();
    await page.getByRole('list', { name: 'Leave days' }).getByRole('listitem').first().waitFor({ timeout: 5000 });
    const s = (await api('/api/catalog')).settings;
    if (s.lunchMinutes !== 45 || s.sounds !== false) throw new Error(JSON.stringify([s.lunchMinutes, s.sounds]));
    await shot('v060-settings', { fullPage: true });
  });

  await step('Calendar: the leave day and a task due date show; clicking the task opens its panel', async () => {
    const dm = (await api('/api/projects')).find((p) => p.name === 'DM Blog');
    await api('/api/tasks', 'POST', { projectId: dm.id, name: 'Calendar check', dueDate: iso(later) });
    await page.goto(base + '/calendar');
    const grid = page.getByRole('grid');
    await grid.getByText('Annual leave').first().waitFor({ timeout: 5000 });
    await grid.getByRole('button', { name: 'Calendar check' }).first().click();
    await page.getByRole('complementary', { name: 'Task details' }).getByLabel('Task name').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Close task details' }).click();
    await shot('v060-calendar');
  });

  await step('Focus mode: opens from the timer, Pomodoro starts and keeps a card when you leave', async () => {
    await api('/api/workday/start', 'POST', { checkInAt: Date.now() - 60 * 60e3 });
    const t = (await api('/api/plan/today'))[0];
    await api('/api/timer/start', 'POST', { projectId: t.projectId, taskId: t.id });
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Focus mode' }).click();
    const focus = page.getByRole('dialog', { name: 'Focus mode' });
    await focus.getByRole('button', { name: /Start Pomodoro/ }).click();
    await focus.getByText(/Focus · round 1/).waitFor({ timeout: 5000 });
    await shot('v060-focus');
    await page.keyboard.press('Escape');
    await focus.waitFor({ state: 'hidden' });
    const card = page.getByRole('status', { name: 'Pomodoro' });
    await card.waitFor({ timeout: 5000 });
    await card.getByRole('button', { name: 'Stop Pomodoro' }).click();
  });

  await step('Idle: after 20 idle minutes with a timer running, removing the time restarts the timer from now', async () => {
    await api('/api/settings', 'PATCH', { idleMinutes: 10 });
    // The timer has run for 30 minutes, 20 of them while the computer was idle.
    await api('/api/timer/start-time', 'PATCH', { startedAt: Date.now() - 30 * 60e3 });
    await page.reload();
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForTimeout(500);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('mt:system-idle', { detail: 1200 })));
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('mt:system-idle', { detail: 2 })));
    const dlg = page.getByRole('dialog', { name: 'You were away' });
    await dlg.waitFor({ timeout: 5000 });
    await shot('v060-idle');
    await dlg.getByRole('button', { name: /and keep working/ }).click();
    await dlg.waitFor({ state: 'hidden' });
    const timer = await api('/api/timer');
    if (!timer.running || Date.now() - timer.running.startedAt > 60_000) throw new Error('timer not restarted now');
  });
}
