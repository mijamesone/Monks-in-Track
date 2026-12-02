/** 0.4.1: Plan cards open their task, the running card shows progress, alerts are coloured, project properties edit in place. */
export default async function ({ page, api, base, step, shot }) {
  await api('/api/workday/start', 'POST', {});
  await page.goto(base + '/plan');
  const today = page.getByRole('region', { name: 'Today', exact: true });

  await step('starting a To Do task moves it to In Progress and the card shows Running with its time', async () => {
    const card = today.getByRole('listitem', { name: 'Case study visuals' });
    await card.getByRole('button', { name: 'Start timer on Case study visuals' }).click();
    await card.getByText('Running', { exact: true }).waitFor({ timeout: 5000 });
    await card.getByText('In Progress', { exact: true }).waitFor({ timeout: 5000 });
    await shot('v041-running-row');
  });

  await step('clicking a task opens its details; Open in project shows it in its project', async () => {
    await today.getByRole('button', { name: 'Onboarding screens v2', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Task details' });
    await panel.getByLabel('Task name').waitFor({ timeout: 5000 });
    await panel.getByRole('link', { name: 'Open in project' }).click();
    await page.waitForURL(/\/projects\/[^?]+\?task=/);
    await page.getByRole('list', { name: 'Task list' }).getByText('Onboarding screens v2').waitFor({ timeout: 5000 });
  });

  await step('project properties edit in place: client and deadline', async () => {
    await page.getByRole('button', { name: /^Edit client/ }).click();
    await page.getByLabel('Client', { exact: true }).fill('Acme Studio');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Edit client (Acme Studio)' }).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: /^Edit deadline/ }).click();
    await page.getByLabel('Deadline', { exact: true }).fill('2030-01-15');
    await page.getByRole('button', { name: 'Edit deadline (2030-01-15)' }).waitFor({ timeout: 5000 });
    const p = (await api('/api/projects')).find((x) => x.name === '(MP) Mingle' || x.reportName === '(MP) Mingle' || x.name === 'Mingle');
    const detail = await api(`/api/projects/${p.id}`);
    if (detail.clientName !== 'Acme Studio' || detail.deadline !== '2030-01-15') throw new Error(JSON.stringify([detail.clientName, detail.deadline]));
    await shot('v041-properties');
  });

  await step('the Alerts card marks the morning message as a reminder', async () => {
    await page.goto(base + '/');
    await page.getByRole('region', { name: 'Alerts', exact: true }).getByText('Reminder:').waitFor({ timeout: 5000 });
  });
}
