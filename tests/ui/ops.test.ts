import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_KEY, api, fixtureFlow, signIn, startDashboard, type DashboardHarness } from './helpers';

describe('dashboard: sandbox, analytics, inbox (R-47, R-48, R-49)', () => {
  let h: DashboardHarness;
  let botId: string;

  beforeAll(async () => {
    h = await startDashboard();
    const bot = await api(h.url, 'POST', '/api/bots', {
      name: 'Support Bot',
      type: 'flow',
      config: { flow: fixtureFlow('support.json') },
    });
    botId = bot.id;
    await api(h.url, 'POST', `/api/bots/${botId}/publish`);
    await signIn(h.page, h.url, ADMIN_KEY);
    await h.page.waitForSelector('#botsTable', { timeout: 60_000 });
  }, 120_000);
  afterAll(() => h.close());

  const chat = async (text: string) => {
    await h.page.fill('#chatInput-inner', text);
    await h.page.click('#chatSendBtn');
  };

  it('walks a full conversation in the sandbox with no real channel (R-47)', { timeout: 120_000 }, async () => {
    await h.page.click('#navSandboxBtn');
    await h.page.waitForSelector('#chatInput-inner');

    await chat('hi');
    await h.page.waitForSelector('#chatLog >> text=Reply 1 for opening hours');

    // Unmatched input re-prompts (also seeds analytics R-34).
    await chat('what is the meaning of life');
    await h.page.waitForSelector('#chatLog >> text=Sorry, reply 1 or 2.');

    // Option press completes the flow.
    await h.page.click('#sandboxOpt-hours');
    await h.page.waitForSelector('#chatLog >> text=We are open 09:00-17:00.');
  });

  it('analytics reflect the sandbox traffic (R-48)', { timeout: 120_000 }, async () => {
    await h.page.click('#sandboxPage-navButton');
    await h.page.waitForSelector('#navAnalyticsBtn');
    await h.page.click('#navAnalyticsBtn');
    await h.page.waitForSelector('#loadAnalyticsBtn');
    await h.page.click('#loadAnalyticsBtn');

    await h.page.waitForSelector('#summaryTotals >> text=total 6 · inbound 3 · outbound 3');
    await h.page.waitForSelector('#channelList >> text=web');
    await h.page.waitForSelector('#unmatchedList >> text=what is the meaning of life');
  });

  it('escalates to the inbox; agent replies via original channel; control returns (R-49)', { timeout: 120_000 }, async () => {
    // Escalate from the sandbox.
    await h.page.click('#analyticsPage-navButton');
    await h.page.click('#navSandboxBtn');
    await chat('hi');
    await h.page.waitForSelector('#sandboxOpt-human');
    await h.page.click('#sandboxOpt-human');
    await h.page.waitForSelector('#chatLog >> text=Connecting you to a human agent');

    // While escalated, the bot stays silent and the message is captured.
    await chat('my invoice is wrong');
    await h.page.waitForSelector('#chatLog >> text=message consumed');

    // Work the inbox.
    await h.page.click('#sandboxPage-navButton');
    await h.page.click('#navInboxBtn');
    await h.page.waitForSelector('#handoffList >> text=web · web:sandbox-dashboard');
    await h.page.click('#handoffList >> text=web · web:sandbox-dashboard');
    await h.page.waitForSelector('#transcriptList >> text=my invoice is wrong');

    await h.page.fill('#replyInput-inner', 'Agent Sam here, fixing it now.');
    await h.page.click('#replySendBtn');
    await h.page.waitForSelector('#transcriptList >> text=Agent Sam here, fixing it now.');

    // The reply went out through the original (web) channel dispatcher.
    expect(h.dispatcher.delivered).toHaveLength(1);
    expect(h.dispatcher.delivered[0]).toMatchObject({
      channel: 'web',
      sender_id: 'web:sandbox-dashboard',
      payload: { text: 'Agent Sam here, fixing it now.' },
    });

    // Return control to the bot; the flow answers again in the sandbox.
    await h.page.click('#returnToBotBtn');
    await h.page.waitForSelector('#handoffList >> text=web · web:sandbox-dashboard', { state: 'detached' });

    await h.page.click('#inboxPage-navButton');
    await h.page.click('#navSandboxBtn');
    await chat('hello again');
    await h.page.waitForSelector('#chatLog >> text=Reply 1 for opening hours, 2 to talk to a human.');
  });
});
