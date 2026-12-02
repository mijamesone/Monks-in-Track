/** 0.8.0: Google Calendar setup screen (Google itself is not reachable in tests; the server side is unit-tested with a fake). */
export default async function ({ page, api, base, step, shot }) {
  await step('Settings › Google Calendar shows the setup steps and checks the client ID', async () => {
    await page.goto(base + '/settings?section=google');
    await page.getByRole('heading', { name: 'Google Calendar', exact: true }).waitFor({ timeout: 5000 });
    await page.getByText(/Create your Google sign-in/).waitFor();
    await page.getByLabel('Client ID').fill('not-a-client-id');
    await page.getByLabel('Client secret').fill('GOCSPX-something');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText(/ends with \.apps\.googleusercontent\.com/).waitFor({ timeout: 5000 });
    await shot('v080-setup', { fullPage: true });
  });

  await step('a valid client is saved, and Connect opens Google sign-in with this computer as the return address', async () => {
    await page.getByLabel('Client ID').fill('1234-abc.apps.googleusercontent.com');
    await page.getByLabel('Client secret').fill('GOCSPX-something');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText(/Client saved: 1234-abc/).waitFor({ timeout: 5000 });
    await page.evaluate(() => {
      window.__opened = [];
      window.open = (u) => (window.__opened.push(u), null);
    });
    await page.getByRole('button', { name: 'Connect Google Calendar' }).click();
    await page.getByText(/Waiting for you to finish/).waitFor({ timeout: 5000 });
    const url = new URL(await page.evaluate(() => window.__opened[0]));
    if (url.origin !== 'https://accounts.google.com') throw new Error('opened ' + url);
    if (!url.searchParams.get('redirect_uri')?.endsWith('/oauth/google/callback')) throw new Error('redirect ' + url.searchParams.get('redirect_uri'));
    if (url.searchParams.get('code_challenge_method') !== 'S256') throw new Error('no PKCE');
  });

  await step('a return from Google that MonksTracker did not start is refused', async () => {
    await page.goto(base + '/oauth/google/callback?code=x&state=forged');
    await page.getByText('Could not connect').waitFor({ timeout: 5000 });
    const s = await api('/api/google/status');
    if (s.connected) throw new Error('connected by a forged return');
  });
}
