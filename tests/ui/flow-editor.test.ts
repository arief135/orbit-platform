import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_KEY, api, fixtureFlow, signIn, startDashboard, type DashboardHarness } from './helpers';

describe('dashboard: flow editor with validation and versions (R-46)', () => {
  let h: DashboardHarness;
  let botId: string;

  beforeAll(async () => {
    h = await startDashboard();
    const bot = await api(h.url, 'POST', '/api/bots', { name: 'Flow Bot', type: 'flow' });
    botId = bot.id;
  }, 120_000);
  afterAll(() => h.close());

  const setEditor = async (flow: unknown) => {
    await h.page.fill('#flowEditor-inner', JSON.stringify(flow, null, 2));
  };

  it('drives draft → validation error → publish → edit → publish → rollback', { timeout: 180_000 }, async () => {
    await signIn(h.page, h.url, ADMIN_KEY);
    await h.page.waitForSelector('#botsTable >> text=Flow Bot');
    await h.page.click('text=Flow Bot');
    await h.page.waitForSelector('#flowEditor-inner');
    await h.page.waitForSelector('#publishedText >> text=not published');

    // An invalid flow shows the specific R-25 error inline and never publishes.
    const broken = { ...fixtureFlow('store-info.json'), start: 'ghost' };
    await setEditor(broken);
    await h.page.click('#publishBtn');
    await h.page.waitForSelector('#detailError >> text=node "ghost" does not exist');
    expect(await h.page.locator('#publishedText').textContent()).toContain('not published');

    // Malformed JSON is caught client-side with its own inline error.
    await h.page.fill('#flowEditor-inner', '{not json');
    await h.page.click('#publishBtn');
    await h.page.waitForSelector('#detailError >> text=not valid JSON');

    // A valid flow publishes as v1.
    await setEditor(fixtureFlow('store-info.json'));
    await h.page.click('#publishBtn');
    await h.page.waitForSelector('#publishedText >> text=published: v1');

    // Edit the draft and publish v2; behavior source switches (R-36–R-38 backend).
    const edited = fixtureFlow('store-info.json');
    edited.nodes.hours.text = 'We are open 24/7.';
    await setEditor(edited);
    await h.page.click('#publishBtn');
    await h.page.waitForSelector('#publishedText >> text=published: v2');
    await h.page.waitForSelector('#versionsList >> text=v2');

    const liveV2 = await api(h.url, 'POST', `/api/sandbox/${botId}/messages`, { sender: 'ui', text: 'hi' });
    expect(JSON.stringify(liveV2)).toContain('Reply 1 for opening hours');

    // Roll back to v1 from the UI.
    await h.page.click('#rollbackBtn');
    await h.page.waitForSelector('#publishedText >> text=published: v1');

    const versions = await api(h.url, 'GET', `/api/bots/${botId}/versions`);
    expect(versions.map((v: { version: number }) => v.version)).toEqual([1, 2]);
  });
});
