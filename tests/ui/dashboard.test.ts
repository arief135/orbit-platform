import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_KEY, api, fill, signIn, startDashboard, type DashboardHarness } from './helpers';

const SECRET_TOKEN = 'super-secret-telegram-token-9876';

describe('dashboard: bot management (R-44, R-45, R-50)', () => {
  let h: DashboardHarness;

  beforeAll(async () => {
    h = await startDashboard();
  }, 120_000);
  afterAll(() => h.close());

  it('signs in and manages a bot end to end through the UI (R-44)', { timeout: 120_000 }, async () => {
    await signIn(h.page, h.url, ADMIN_KEY);
    await h.page.waitForSelector('#botsTable', { timeout: 60_000 });

    // Create.
    await h.page.click('#addBotBtn');
    await h.page.waitForSelector('#newBotName-inner');
    await fill(h.page, 'newBotName', 'Support Bot');
    await h.page.click('#createBotBtn');
    await h.page.waitForSelector('text=Support Bot');

    // Open detail and rename.
    await h.page.click('text=Support Bot');
    await h.page.waitForSelector('#botNameInput-inner');
    await fill(h.page, 'botNameInput', 'Support Bot v2');
    await h.page.click('#saveBotBtn');
    await h.page.waitForSelector('#botDetailPage-title >> text=Support Bot v2');

    // Bind a channel through the UI (R-45): credential entered write-only.
    await fill(h.page, 'bindValueInput', SECRET_TOKEN);
    await h.page.click('#bindBtn');
    await h.page.waitForSelector('#bindingsList >> text=telegram');

    // The masked value renders; the plaintext token never does (R-45).
    const content = await h.page.content();
    expect(content).toContain(`bot_token: ****${SECRET_TOKEN.slice(-4)}`);
    expect(content).not.toContain(SECRET_TOKEN);

    // Back to the list; delete the bot.
    await h.page.click('#botDetailPage-navButton');
    await h.page.waitForSelector('#botsTable');
    await h.page.click('button[id^="deleteBot-"]');
    await h.page.waitForSelector('#botsTable >> text=Support Bot v2', { state: 'detached' });

    const bots = await api(h.url, 'GET', '/api/bots');
    expect(bots).toEqual([]);
  });

  it('rejects a wrong API key at sign-in', { timeout: 120_000 }, async () => {
    await h.page.evaluate('window.localStorage.clear()');
    await signIn(h.page, h.url, 'wrong-key-1234567890');
    await h.page.waitForSelector('#loginError >> text=Invalid API key.');
  });

  it('hides every write control from a viewer (R-50)', { timeout: 120_000 }, async () => {
    const seeded = await api(h.url, 'POST', '/api/bots', { name: 'Read Only Bot', type: 'flow' });
    await api(h.url, 'POST', '/api/keys', { key: 'viewer-key-1234567890', role: 'viewer', bot_ids: null });

    await h.page.evaluate('window.localStorage.clear()');
    await signIn(h.page, h.url, 'viewer-key-1234567890');
    await h.page.waitForSelector('#botsTable');
    await h.page.waitForSelector('text=Read Only Bot');

    // UI5 renders visible:false controls not at all — the buttons must be absent.
    expect(await h.page.locator('#addBotBtn').count()).toBe(0);
    expect(await h.page.locator(`#deleteBot-${seeded.id}`).count()).toBe(0);

    await h.page.click('text=Read Only Bot');
    await h.page.waitForSelector('#botNameInput-inner');
    expect(await h.page.locator('#saveBotBtn').count()).toBe(0);
    expect(await h.page.locator('#bindBtn').count()).toBe(0);
    expect(await h.page.locator('#botNameInput-inner').isDisabled()).toBe(true);
  });
});
