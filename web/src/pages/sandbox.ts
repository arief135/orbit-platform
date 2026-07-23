sap.ui.define([], function () {
  'use strict';

  /** In-app sandbox chat (R-47): walks a real conversation with no channel. */
  function create(ctx: any): any {
    const botSelect = new sap.m.Select('sandboxBotSelect', { width: '16rem' });
    const chatLog = new sap.m.List('chatLog', { showNoData: false });
    const input = new sap.m.Input('chatInput', { width: '100%', placeholder: 'Say something…' });

    const addLine = (who: string, text: string): void => {
      chatLog.addItem(new sap.m.StandardListItem({ title: text, info: who }));
    };

    async function send(message: { text?: string; button_id?: string }, label: string): Promise<void> {
      const botId = botSelect.getSelectedKey();
      if (!botId) return;
      addLine('you', label);
      const reply = await ctx.api.sandboxSend(botId, 'dashboard', message);
      if (reply?.note) {
        addLine('system', reply.note);
        return;
      }
      const payload = reply.payload;
      addLine('bot', payload.text ?? JSON.stringify(payload));
      if (reply.type === 'button') {
        const buttons = new sap.m.HBox({
          items: payload.buttons.map(
            (b: { id: string; label: string }) =>
              new sap.m.Button(`sandboxOpt-${b.id}`, {
                text: b.label,
                press: () => send({ button_id: b.id }, `[${b.label}]`),
              }),
          ),
        });
        chatLog.addItem(new sap.m.CustomListItem({ content: [buttons] }));
      }
    }

    const sendText = () => {
      const text = input.getValue().trim();
      if (!text) return;
      input.setValue('');
      send({ text }, text);
    };
    input.attachSubmit(sendText);

    async function refreshBots(): Promise<void> {
      const bots = await ctx.api.listBots();
      botSelect.destroyItems();
      for (const bot of bots) {
        botSelect.addItem(new sap.ui.core.Item({ key: bot.id, text: bot.name }));
      }
      if (bots.length > 0 && !botSelect.getSelectedKey()) botSelect.setSelectedKey(bots[0].id);
    }

    const page = new sap.m.Page('sandboxPage', {
      title: 'Sandbox',
      showNavButton: true,
      navButtonPress: () => ctx.toPage('botsPage'),
      content: [
        new sap.m.Toolbar({
          content: [
            new sap.m.Label({ text: 'Bot', labelFor: 'sandboxBotSelect' }),
            botSelect,
            new sap.m.Button('clearChatBtn', { text: 'Clear', press: () => chatLog.destroyItems() }),
          ],
        }),
        chatLog,
      ],
      footer: new sap.m.Toolbar({
        content: [input, new sap.m.Button('chatSendBtn', { text: 'Send', type: 'Emphasized', press: sendText })],
      }),
    });
    page.addEventDelegate({ onBeforeShow: refreshBots });
    return page;
  }

  return { create };
});
