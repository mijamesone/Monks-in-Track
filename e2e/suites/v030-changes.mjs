/** 0.3.0: 12-hour clock, Discord-style messages, editable break messages, dialog drafts. */
export default async function ({ page, api, base, step, shot }) {
  await api('/api/workday/start', 'POST', { checkInAt: Date.now() - 60 * 60e3 });

  await page.goto(base + '/');
  await step('times show in the 12-hour clock', async () => {
    await page.getByText(/Checked in at/).first().waitFor({ timeout: 5000 });
    const text = await page.getByText(/Checked in at/).first().textContent();
    if (!/\d{1,2}:\d{2} (AM|PM)/.test(text ?? '')) throw new Error('not 12-hour: ' + text);
  });

  await step('the morning message uses Discord formatting, with a preview', async () => {
    const wd = (await api('/api/workday')).workday.workday;
    const r = await api('/api/reports/generate', 'POST', { type: 'morning', workdayId: wd.id });
    if (r.text.split('\n')[0] !== '**Started my day**') throw new Error('first line: ' + r.text.split('\n')[0]);
    if (!r.text.includes('**Blocker:** ')) throw new Error('blocker line not bold');
    await page.getByRole('button', { name: 'Morning setup' }).click();
    const dlg = page.getByRole('dialog', { name: 'Start Workday' });
    await dlg.getByRole('button', { name: 'Next' }).click();
    await dlg.getByRole('button', { name: 'Next' }).click();
    await dlg.getByRole('button', { name: 'Save and write message' }).click();
    const preview = dlg.getByLabel('Discord preview');
    await preview.waitFor({ timeout: 5000 });
    await preview.locator('strong', { hasText: 'Started my day' }).waitFor();
    await shot('v030-discord-preview');
    await dlg.getByRole('button', { name: 'Start working' }).click();
  });

  await step('Settings › Messages switches to plain text and back', async () => {
    await page.goto(base + '/settings');
    await page.getByRole('button', { name: /Messages/ }).click();
    await page.getByLabel(/Plain text/).check();
    await page.waitForTimeout(600);
    const wd = (await api('/api/workday')).workday.workday;
    const plain = await api('/api/reports/generate', 'POST', { type: 'morning', workdayId: wd.id });
    if (plain.text.split('\n')[0] !== 'Started my day') throw new Error('plain first line: ' + plain.text.split('\n')[0]);
    await page.getByLabel(/Discord formatting/).check();
    await page.waitForTimeout(600);
  });

  await page.goto(base + '/');
  await step('break messages: edit one in the menu, and save your own for next time', async () => {
    await page.getByRole('button', { name: 'Take a break' }).click();
    const dlg = page.getByRole('dialog', { name: 'Take a break' });
    await dlg.getByRole('button', { name: /Short break/ }).click();
    await dlg.getByRole('button', { name: '15m', exact: true }).click();
    await dlg.getByRole('button', { name: 'Next' }).click();
    await dlg.getByRole('button', { name: 'Edit “Taking a break for 15 mins”' }).click();
    await dlg.getByLabel('Edit message').fill('Taking a short break for {time}');
    await dlg.getByRole('button', { name: 'Save message' }).click();
    await dlg.getByText('Taking a short break for 15 mins').waitFor({ timeout: 5000 });
    await dlg.getByLabel('Write my own').check();
    await dlg.getByLabel('Your message').fill('Out for tea, back in 15 mins');
    await shot('v030-break-edit');
    await dlg.getByRole('button', { name: 'Start without message' }).click();
    await page.getByRole('dialog', { name: 'Enjoy your break' }).getByRole('button', { name: 'Close' }).click();
    const reasons = (await api('/api/catalog')).settings.breakReasons;
    if (!reasons.includes('Taking a short break for {time}')) throw new Error('edit not saved: ' + reasons.join(' | '));
    if (!reasons.includes('Out for tea, back in {time}')) throw new Error('own message not saved as a template: ' + reasons.join(' | '));
    await api('/api/breaks/cancel', 'POST', {});
  });

  await step('End Workday keeps what you entered when you click outside; Cancel discards it', async () => {
    const t = await api('/api/timer');
    if (t.running) await api('/api/timer/stop', 'POST', {});
    await page.reload();
    await page.getByRole('button', { name: 'End Workday' }).first().click();
    const end = page.getByRole('dialog', { name: 'End Workday' });
    await end.getByLabel('I’m leaving early and will make up the time').check();
    await end.getByLabel('Reason (optional)').fill('internet down at home');
    await page.mouse.click(8, 8); // the dimmed area outside the dialog
    await end.waitFor({ state: 'hidden', timeout: 3000 });
    await page.getByRole('button', { name: 'End Workday' }).first().click();
    await end.getByText(/Draft · continuing/).waitFor({ timeout: 3000 });
    if ((await end.getByLabel('Reason (optional)').inputValue()) !== 'internet down at home') throw new Error('draft not kept');
    await shot('v030-draft');
    await end.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'End Workday' }).first().click();
    if (await end.getByText(/Draft · continuing/).count()) throw new Error('Cancel did not discard the draft');
    await end.getByRole('button', { name: 'Cancel' }).click();
  });
}
