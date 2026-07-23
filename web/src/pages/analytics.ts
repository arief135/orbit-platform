sap.ui.define([], function () {
  'use strict';

  /** Analytics dashboards (R-48): volume, per-channel, drop-off, unmatched. */
  function create(ctx: any): any {
    const botSelect = new sap.m.Select('analyticsBotSelect', { width: '16rem' });
    const totals = new sap.m.Text('summaryTotals', { text: 'No data loaded.' });
    const channelList = new sap.m.List('channelList', { headerText: 'Per channel' });
    const dropoffList = new sap.m.List('dropoffList', { headerText: 'Flow drop-off points' });
    const unmatchedList = new sap.m.List('unmatchedList', { headerText: 'Unmatched inputs' });

    async function load(): Promise<void> {
      const botId = botSelect.getSelectedKey();
      if (!botId) return;
      const [summary, dropoff, unmatched] = await Promise.all([
        ctx.api.analytics(botId, 'summary'),
        ctx.api.analytics(botId, 'dropoff'),
        ctx.api.analytics(botId, 'unmatched'),
      ]);

      totals.setText(
        `total ${summary.total} · inbound ${summary.inbound} · outbound ${summary.outbound}`,
      );
      channelList.destroyItems();
      for (const [channel, counts] of Object.entries<any>(summary.by_channel)) {
        channelList.addItem(
          new sap.m.StandardListItem({
            title: channel,
            description: `inbound ${counts.inbound} · outbound ${counts.outbound}`,
          }),
        );
      }
      dropoffList.destroyItems();
      for (const point of dropoff) {
        dropoffList.addItem(
          new sap.m.StandardListItem({ title: point.node, info: `${point.count} stuck` }),
        );
      }
      unmatchedList.destroyItems();
      for (const row of unmatched) {
        unmatchedList.addItem(
          new sap.m.StandardListItem({
            title: row.input,
            description: `at ${row.node} · ${row.channel} · ${row.sender_id}`,
          }),
        );
      }
    }

    async function refreshBots(): Promise<void> {
      const bots = await ctx.api.listBots();
      botSelect.destroyItems();
      for (const bot of bots) {
        botSelect.addItem(new sap.ui.core.Item({ key: bot.id, text: bot.name }));
      }
      if (bots.length > 0 && !botSelect.getSelectedKey()) botSelect.setSelectedKey(bots[0].id);
    }

    const page = new sap.m.Page('analyticsPage', {
      title: 'Analytics',
      showNavButton: true,
      navButtonPress: () => ctx.toPage('botsPage'),
      content: [
        new sap.m.Toolbar({
          content: [
            new sap.m.Label({ text: 'Bot', labelFor: 'analyticsBotSelect' }),
            botSelect,
            new sap.m.Button('loadAnalyticsBtn', { text: 'Load', type: 'Emphasized', press: load }),
          ],
        }),
        new sap.m.Panel({ headerText: 'Message volume (R-33)', content: [totals, channelList] }),
        new sap.m.Panel({ headerText: 'Drop-off', content: [dropoffList] }),
        new sap.m.Panel({ headerText: 'Unmatched (R-34)', content: [unmatchedList] }),
      ],
    });
    page.addEventDelegate({ onBeforeShow: refreshBots });
    return page;
  }

  return { create };
});
