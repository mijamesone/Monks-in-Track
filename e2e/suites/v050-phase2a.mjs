/** 0.5.0 (Phase 2, part A): command palette, task panel, notes, activity. */
export default async function ({ page, api, base, step, shot }) {
  await api('/api/workday/start', 'POST', {});
  await page.goto(base + '/');
  await page.getByRole('heading', { level: 1 }).waitFor();
  const palette = page.getByRole('dialog', { name: 'Command palette' });

  await step('Ctrl K opens the palette; typing a page name and Enter goes there', async () => {
    await page.keyboard.press('Control+k');
    await palette.waitFor();
    await page.keyboard.type('plan');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/plan$/);
    await palette.waitFor({ state: 'hidden' });
  });

  await step('a task found in the palette, Shift+Enter starts its timer', async () => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Case study');
    await palette.getByRole('option', { name: /Case study visuals/ }).waitFor();
    await page.keyboard.press('Shift+Enter');
    await page.getByRole('button', { name: 'Pause timer' }).waitFor({ timeout: 5000 });
  });

  await step('the palette offers Pause timer while a timer runs', async () => {
    await page.keyboard.press('Control+k');
    await palette.getByRole('option', { name: /Pause timer/ }).click();
    await page.getByText('Paused', { exact: true }).first().waitFor({ timeout: 5000 });
  });

  const panel = page.getByRole('complementary', { name: 'Task details' });
  await step('clicking a task opens the panel; change status, add a subtask and a note there', async () => {
    await page.getByRole('region', { name: 'Today', exact: true }).getByRole('button', { name: 'Onboarding screens v2', exact: true }).click();
    await panel.getByLabel('Task name').waitFor({ timeout: 5000 });
    const cat = await api('/api/catalog');
    const review = cat.statuses.find((s) => s.key === 'in_review');
    await panel.getByLabel('Status').selectOption(review.id);
    await panel.getByLabel('New subtask').fill('Empty states 45m');
    await page.keyboard.press('Enter');
    await panel.getByRole('region', { name: 'Subtasks' }).getByText('Empty states').waitFor({ timeout: 5000 });
    await panel.getByLabel('New note').fill('Client wants dark mode screens too');
    await panel.getByRole('button', { name: 'Add note' }).click();
    await panel.getByText('Client wants dark mode screens too').waitFor({ timeout: 5000 });
    await panel.getByRole('tab', { name: 'activity' }).click();
    await panel.getByText(/Status:/).first().waitFor({ timeout: 5000 });
    await shot('v050-panel');
    await panel.getByRole('button', { name: 'Close task details' }).click();
    await panel.waitFor({ state: 'hidden' });
  });

  await step('Notes screen: write a note for a project and make it a task', async () => {
    await page.goto(base + '/notes');
    const dm = (await api('/api/projects')).find((p) => p.name === 'DM Blog');
    await page.getByLabel('New note').fill('Animated blog covers 1h');
    await page.getByLabel('Note for project').selectOption(dm.id);
    await page.getByRole('button', { name: 'Add note' }).click();
    const note = page.getByRole('listitem', { name: 'Animated blog covers 1h' });
    await note.waitFor({ timeout: 5000 });
    await note.getByRole('button', { name: 'Make task' }).click();
    await note.getByLabel('Plan the task for').selectOption('this_week');
    await note.getByRole('button', { name: 'Create task' }).click();
    await note.waitFor({ state: 'hidden', timeout: 5000 });
    const tasks = await api(`/api/projects/${dm.id}/tasks`);
    const t = tasks.find((x) => x.name === 'Animated blog covers');
    if (!t || t.estimateMinutes !== 60 || t.planBucket !== 'this_week') throw new Error('task not made: ' + JSON.stringify(t));
  });

  await step('the project Activity tab lists the changes', async () => {
    const dm = (await api('/api/projects')).find((p) => p.name === 'DM Blog');
    await page.goto(base + `/projects/${dm.id}`);
    await page.getByRole('tab', { name: 'activity' }).click();
    await page.getByText('Created Animated blog covers').waitFor({ timeout: 5000 });
    await shot('v050-activity');
  });
}
