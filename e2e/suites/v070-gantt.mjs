/** 0.7.0 (Phase 2, part C): Gantt timeline — bars from dates, drag to move or resize, click a day to schedule. */
export default async function ({ page, api, base, step, shot }) {
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  const dm = (await api('/api/projects')).find((p) => p.name === 'DM Blog');
  const tasks = await api(`/api/projects/${dm.id}/tasks`);
  const blog = tasks.find((t) => t.name === 'Blog visuals');
  const responsive = tasks.find((t) => t.name === 'Responsive versions');
  await api(`/api/tasks/${blog.id}`, 'PATCH', { startDate: day(1), dueDate: day(3) });
  await api(`/api/tasks/${responsive.id}`, 'PATCH', { startDate: null, dueDate: null, plannedDate: null });

  await page.goto(base + `/projects/${dm.id}`);
  await page.getByRole('tab', { name: 'timeline' }).click();
  const timeline = page.getByLabel('Timeline', { exact: true });
  await timeline.waitFor({ timeout: 5000 });

  await step('a task with dates shows a bar; dragging it two days later moves both dates', async () => {
    const bar = timeline.getByRole('button', { name: /^Blog visuals:/ });
    await bar.waitFor({ timeout: 5000 });
    const box = await bar.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 });
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    const t = (await api(`/api/projects/${dm.id}/tasks`)).find((x) => x.id === blog.id);
    if (t.startDate !== day(3) || t.dueDate !== day(5)) throw new Error(`dates ${t.startDate} – ${t.dueDate}`);
    await shot('v070-timeline');
  });

  await step('dragging the right end changes only the due date', async () => {
    const bar = timeline.getByRole('button', { name: /^Blog visuals:/ });
    await bar.evaluate((el) => el.scrollIntoView({ inline: 'center', block: 'nearest' }));
    await page.waitForTimeout(200);
    const box = await bar.boundingBox();
    await bar.hover();
    await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 3 + 40, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    const t = (await api(`/api/projects/${dm.id}/tasks`)).find((x) => x.id === blog.id);
    if (t.startDate !== day(3) || t.dueDate !== day(6)) throw new Error(`dates ${t.startDate} – ${t.dueDate}`);
  });

  await step('an undated task is scheduled by clicking a day on its row', async () => {
    const row = timeline.locator('div.relative.flex', { has: page.getByRole('button', { name: 'Responsive versions', exact: true }) });
    await row.getByRole('button', { name: 'Responsive versions', exact: true }).evaluate((el) => el.closest('[aria-label="Timeline"]').scrollLeft = 0);
    await page.getByRole('tab', { name: 'tasks' }).click();
    await page.getByRole('tab', { name: 'timeline' }).click();
    const hint = row.getByText('No dates · click a day');
    await hint.waitFor({ timeout: 5000 });
    // Let the timeline finish scrolling to today before measuring.
    await page.waitForTimeout(600);
    let t;
    for (let attempt = 0; attempt < 3; attempt++) {
      const box = await hint.boundingBox();
      // The hint sits just after today's column; click the day it starts in.
      await page.mouse.click(box.x + 2, box.y + box.height / 2);
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(200);
        t = (await api(`/api/projects/${dm.id}/tasks`)).find((x) => x.id === responsive.id);
        if (t.startDate) break;
      }
      if (t.startDate) break;
    }
    if (!t.startDate || t.startDate !== t.dueDate) throw new Error(`dates ${t.startDate} – ${t.dueDate}`);
  });

  await step('clicking a bar (without dragging) opens the task panel; Plan has a Gantt view too', async () => {
    await timeline.getByRole('button', { name: /^Blog visuals:/ }).click();
    await page.getByRole('complementary', { name: 'Task details' }).getByLabel('Start date').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Close task details' }).click();
    await page.goto(base + '/plan');
    await page.getByRole('tab', { name: 'Gantt' }).click();
    await page.getByLabel('Timeline', { exact: true }).getByRole('button', { name: /^Blog visuals:/ }).waitFor({ timeout: 5000 });
    await shot('v070-plan-gantt');
  });
}
