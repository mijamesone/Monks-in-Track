/** 0.8.1: Today's tasks can be picked in Start Workday; new projects show in Plan and Start Workday; Backlog is called To Do. */
export default async function ({ page, api, base, step, shot }) {
  const cat = await api('/api/catalog');
  const company = cat.companies[0];

  await step('a new project with no tasks shows in Plan › To Do; Today makes its first task there', async () => {
    const p = await api('/api/projects', 'POST', { name: 'Ads Design', companyId: company.id });
    await page.goto(base + '/plan');
    const todo = page.getByRole('region', { name: 'To Do', exact: true });
    const card = todo.getByRole('listitem', { name: 'Project Ads Design' });
    await card.waitFor({ timeout: 5000 });
    await shot('v081-plan-project');
    await card.getByRole('button', { name: 'Plan Ads Design for Today' }).click();
    await page.getByRole('region', { name: 'Today', exact: true }).getByRole('listitem', { name: 'Ads Design' }).waitFor({ timeout: 5000 });
    await card.waitFor({ state: 'hidden' });
    const tasks = await api(`/api/projects/${p.id}/tasks`);
    if (tasks.length !== 1 || tasks[0].planBucket !== 'today') throw new Error(JSON.stringify(tasks));
  });

  await step('Start Workday, opened earlier today as a draft, still offers tasks added to Today since', async () => {
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Start Workday' }).click();
    const dlg = page.getByRole('dialog', { name: 'Start Workday' });
    await dlg.getByRole('button', { name: 'Next' }).click();
    // Close with a click outside: the draft keeps step 2. Then add a task to Today and reopen.
    await page.keyboard.press('Escape');
    const p = (await api('/api/projects')).find((x) => x.name === 'Ads Design');
    await api('/api/tasks', 'POST', { projectId: p.id, name: 'Concepts', planBucket: 'today' });
    await page.reload();
    await page.getByRole('button', { name: /Morning setup|Start Workday/ }).first().click();
    const today = dlg.getByRole('region', { name: 'From Today' });
    const inFocus = dlg.getByRole('list', { name: "Today's focus" });
    // Either already carried into focus, or offered under From Today.
    await Promise.race([inFocus.getByText('Concepts').waitFor({ timeout: 5000 }), today.getByText('Concepts').waitFor({ timeout: 5000 })]);
    await shot('v081-focus');
  });

  await step('a project without tasks can be added to focus from Start Workday', async () => {
    await api('/api/projects', 'POST', { name: 'Brand Refresh', companyId: company.id });
    await page.reload();
    await page.getByRole('button', { name: /Morning setup|Start Workday/ }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Start Workday' });
    const section = dlg.getByRole('region', { name: 'Projects without tasks' });
    await section.getByRole('button', { name: 'Add Brand Refresh to focus' }).click();
    await dlg.getByRole('list', { name: "Today's focus" }).getByText('Brand Refresh').first().waitFor({ timeout: 5000 });
  });
}
