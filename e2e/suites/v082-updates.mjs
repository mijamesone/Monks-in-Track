/** 0.8.2: updates inside the app (the Windows app's bridge is simulated here; the real one is checked in Electron). */
export default async function ({ page, base, step, shot }) {
  await page.addInitScript(() => {
    const listeners = new Set();
    let state = { status: 'none', current: '0.8.2', checkedAt: Date.now() };
    window.__installs = 0;
    window.monksDesktop = {
      getUpdate: async () => state,
      checkForUpdates: async () => {
        state = { status: 'ready', current: '0.8.2', version: '0.8.3' };
        for (const l of listeners) l(state);
        return state;
      },
      installUpdate: async () => void window.__installs++,
      onUpdate: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    };
  });

  await step('Settings › About shows the version; Check for updates finds one and offers Restart', async () => {
    await page.goto(base + '/settings?section=about');
    await page.getByText('MonksTracker 0.8.2').waitFor({ timeout: 5000 });
    await page.getByText(/You have the latest version/).waitFor();
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await page.getByText(/0\.8\.3.*ready/).waitFor({ timeout: 5000 });
    await shot('v082-about');
  });

  await step('the top bar shows Restart to update, which installs it', async () => {
    await page.getByRole('banner').getByRole('button', { name: 'Restart to update' }).click();
    const n = await page.evaluate(() => window.__installs);
    if (n !== 1) throw new Error('install not called');
  });
}
