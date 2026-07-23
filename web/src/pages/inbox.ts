sap.ui.define([], function () {
  'use strict';

  /** Human handoff inbox (R-49): view, reply through the original channel, return to bot. */
  function create(ctx: any): any {
    let currentId: string | null = null;

    const handoffList = new sap.m.List('handoffList', { headerText: 'Open conversations' });
    const transcriptList = new sap.m.List('transcriptList', { headerText: 'Transcript', showNoData: false });
    const replyInput = new sap.m.Input('replyInput', { width: '100%', placeholder: 'Reply as agent…' });

    async function openHandoff(id: string): Promise<void> {
      currentId = id;
      const detail = await ctx.api.handoff(id);
      transcriptList.destroyItems();
      for (const entry of detail.transcript) {
        transcriptList.addItem(
          new sap.m.StandardListItem({
            title: entry.payload.text ?? JSON.stringify(entry.payload),
            info: entry.direction === 'in' ? 'user' : 'agent',
          }),
        );
      }
    }

    async function refresh(): Promise<void> {
      const handoffs = await ctx.api.handoffs();
      handoffList.destroyItems();
      for (const handoff of handoffs) {
        handoffList.addItem(
          new sap.m.StandardListItem({
            title: `${handoff.channel} · ${handoff.sender_id}`,
            description: `bot ${handoff.bot_id}`,
            type: 'Active',
            press: () => openHandoff(handoff.id),
          }),
        );
      }
      if (handoffs.length === 0) {
        currentId = null;
        transcriptList.destroyItems();
      }
    }

    const sendReply = async (): Promise<void> => {
      if (!currentId || !replyInput.getValue().trim()) return;
      await ctx.api.handoffReply(currentId, replyInput.getValue().trim());
      replyInput.setValue('');
      openHandoff(currentId);
    };
    replyInput.attachSubmit(sendReply);

    const page = new sap.m.Page('inboxPage', {
      title: 'Handoff inbox',
      showNavButton: true,
      navButtonPress: () => ctx.toPage('botsPage'),
      content: [
        new sap.m.Toolbar({
          content: [
            new sap.m.Button('refreshInboxBtn', { icon: 'sap-icon://refresh', text: 'Refresh', press: refresh }),
            new sap.m.ToolbarSpacer(),
            new sap.m.Button('returnToBotBtn', {
              text: 'Return to bot',
              press: async () => {
                if (!currentId) return;
                await ctx.api.handoffReturn(currentId);
                refresh();
              },
            }),
          ],
        }),
        handoffList,
        transcriptList,
      ],
      footer: new sap.m.Toolbar({
        content: [replyInput, new sap.m.Button('replySendBtn', { text: 'Send reply', type: 'Emphasized', press: sendReply })],
      }),
    });
    page.addEventDelegate({ onBeforeShow: refresh });
    return page;
  }

  return { create };
});
