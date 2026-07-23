sap.ui.define([], function () {
  'use strict';

  /** Bot list: CRUD entry point of the dashboard (R-44). */
  function create(ctx: any): any {
    const table = new sap.m.Table('botsTable', {
      columns: [
        new sap.m.Column({ header: new sap.m.Text({ text: 'Name' }) }),
        new sap.m.Column({ header: new sap.m.Text({ text: 'Type' }) }),
        new sap.m.Column({ header: new sap.m.Text({ text: 'Published' }) }),
        new sap.m.Column({ header: new sap.m.Text({ text: '' }) }),
      ],
    });

    async function refresh(): Promise<void> {
      const bots = await ctx.api.listBots();
      // destroyItems (not removeAllItems): rows carry stable ids, so the old
      // controls must be destroyed before rows with the same ids are recreated.
      table.destroyItems();
      for (const bot of bots) {
        table.addItem(
          new sap.m.ColumnListItem({
            type: 'Active',
            press: () => ctx.openBot(bot.id),
            cells: [
              new sap.m.Text({ text: bot.name }),
              new sap.m.Text({ text: bot.type }),
              new sap.m.Text({ text: bot.published_version ? `v${bot.published_version}` : 'draft only' }),
              new sap.m.Button(`deleteBot-${bot.id}`, {
                icon: 'sap-icon://delete',
                visible: ctx.canWrite(),
                press: async () => {
                  await ctx.api.deleteBot(bot.id);
                  refresh();
                },
              }),
            ],
          }),
        );
      }
    }

    function openCreateDialog(): void {
      const name = new sap.m.Input('newBotName', { placeholder: 'Bot name' });
      const type = new sap.m.Select('newBotType', {
        items: [
          new sap.ui.core.Item({ key: 'flow', text: 'flow' }),
          new sap.ui.core.Item({ key: 'webhook', text: 'webhook' }),
        ],
      });
      const dialog = new sap.m.Dialog('addBotDialog', {
        title: 'Create bot',
        content: [name, type],
        beginButton: new sap.m.Button('createBotBtn', {
          text: 'Create',
          type: 'Emphasized',
          press: async () => {
            await ctx.api.createBot(name.getValue(), type.getSelectedKey());
            dialog.close();
            refresh();
          },
        }),
        endButton: new sap.m.Button({ text: 'Cancel', press: () => dialog.close() }),
        afterClose: () => dialog.destroy(),
      });
      dialog.open();
    }

    const page = new sap.m.Page('botsPage', {
      title: 'Orbit — Bots',
      headerContent: [
        new sap.m.Button('navSandboxBtn', { text: 'Sandbox', press: () => ctx.toPage('sandboxPage') }),
        new sap.m.Button('navAnalyticsBtn', { text: 'Analytics', press: () => ctx.toPage('analyticsPage') }),
        new sap.m.Button('navInboxBtn', { text: 'Inbox', press: () => ctx.toPage('inboxPage') }),
        new sap.m.Button('signOutBtn', { icon: 'sap-icon://log', press: () => ctx.signOut() }),
      ],
      content: [
        new sap.m.Toolbar({
          content: [
            new sap.m.Title({ text: 'Bots' }),
            new sap.m.ToolbarSpacer(),
            new sap.m.Button('addBotBtn', {
              text: 'Add bot',
              type: 'Emphasized',
              visible: ctx.canWrite(),
              press: openCreateDialog,
            }),
            new sap.m.Button('refreshBotsBtn', { icon: 'sap-icon://refresh', press: refresh }),
          ],
        }),
        table,
      ],
    });

    page.addEventDelegate({ onBeforeShow: refresh });
    return page;
  }

  return { create };
});
