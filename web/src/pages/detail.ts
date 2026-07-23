sap.ui.define([], function () {
  'use strict';

  /**
   * Bot detail: draft editing, channel bindings (R-45: credentials entered
   * write-only, listed masked). Write controls hidden for viewers (R-50).
   */
  async function create(ctx: any, botId: string): Promise<any> {
    const bot = await ctx.api.getBot(botId);
    const error = new sap.m.MessageStrip('detailError', { type: 'Error', visible: false, showIcon: true });
    const showError = (message: string) => {
      error.setText(message);
      error.setVisible(true);
    };
    const clearError = () => error.setVisible(false);

    const nameInput = new sap.m.Input('botNameInput', { value: bot.name, enabled: ctx.canWrite() });

    const bindingsList = new sap.m.List('bindingsList', {
      headerText: 'Channel bindings (credentials always masked)',
    });
    async function refreshBindings(): Promise<void> {
      const bindings = await ctx.api.bindings(botId);
      bindingsList.destroyItems();
      for (const binding of bindings) {
        bindingsList.addItem(
          new sap.m.StandardListItem({
            title: binding.channel,
            description: Object.entries(binding.credentials)
              .map(([k, v]) => `${k}: ${v}`)
              .join(', '),
          }),
        );
      }
    }

    // --- Flow editor + versioning (R-46) ---
    const flowEditor = new sap.m.TextArea('flowEditor', {
      width: '100%',
      rows: 14,
      editable: ctx.canWrite(),
      value: bot.config.flow ? JSON.stringify(bot.config.flow, null, 2) : '',
      placeholder: 'Paste a flow definition (JSON) here…',
    });
    const publishedText = new sap.m.Text('publishedText', { text: '' });
    const versionsList = new sap.m.List('versionsList', { headerText: 'Versions' });

    async function refreshVersions(): Promise<void> {
      const [fresh, versions] = await Promise.all([ctx.api.getBot(botId), ctx.api.versions(botId)]);
      publishedText.setText(
        fresh.published_version ? `published: v${fresh.published_version}` : 'not published',
      );
      versionsList.destroyItems();
      for (const v of versions) {
        versionsList.addItem(
          new sap.m.StandardListItem({
            title: `v${v.version}`,
            description: v.created_at,
            info: v.version === fresh.published_version ? 'live' : '',
          }),
        );
      }
    }

    const saveDraft = async (): Promise<boolean> => {
      clearError();
      let flow: unknown;
      try {
        flow = JSON.parse(flowEditor.getValue());
      } catch (err: any) {
        showError(`Flow is not valid JSON: ${err.message}`);
        return false;
      }
      try {
        await ctx.api.updateBot(botId, { config: { ...bot.config, flow } });
        return true;
      } catch (err: any) {
        showError(err.message);
        return false;
      }
    };

    const flowPanel = new sap.m.Panel({
      headerText: 'Flow definition (draft — live conversations use the published version)',
      visible: bot.type === 'flow',
      content: [
        flowEditor,
        new sap.m.Toolbar({
          content: [
            new sap.m.Button('saveDraftBtn', {
              text: 'Save draft',
              visible: ctx.canWrite(),
              press: saveDraft,
            }),
            new sap.m.Button('publishBtn', {
              text: 'Publish',
              type: 'Emphasized',
              visible: ctx.canWrite(),
              press: async () => {
                if (!(await saveDraft())) return;
                try {
                  await ctx.api.publish(botId);
                  refreshVersions();
                } catch (err: any) {
                  showError(err.message);
                }
              },
            }),
            new sap.m.Button('rollbackBtn', {
              text: 'Roll back',
              visible: ctx.canWrite(),
              press: async () => {
                clearError();
                try {
                  await ctx.api.rollback(botId);
                  refreshVersions();
                } catch (err: any) {
                  showError(err.message);
                }
              },
            }),
            new sap.m.ToolbarSpacer(),
            publishedText,
          ],
        }),
        versionsList,
      ],
    });

    const bindChannel = new sap.m.Select('bindChannelSelect', {
      items: ['telegram', 'whatsapp', 'slack', 'web'].map(
        (channel) => new sap.ui.core.Item({ key: channel, text: channel }),
      ),
    });
    const bindKey = new sap.m.Input('bindKeyInput', { value: 'bot_token', width: '10rem' });
    const bindValue = new sap.m.Input('bindValueInput', {
      type: 'Password',
      placeholder: 'secret value',
      width: '16rem',
    });

    const page = new sap.m.Page('botDetailPage', {
      title: `${bot.name} (${bot.type})`,
      showNavButton: true,
      navButtonPress: () => ctx.toPage('botsPage'),
      content: [
        error,
        new sap.m.Panel({
          headerText: 'Bot',
          content: [
            new sap.m.HBox({
              alignItems: 'Center',
              items: [
                new sap.m.Label({ text: 'Name', labelFor: 'botNameInput' }).addStyleClass('sapUiTinyMarginEnd'),
                nameInput,
                new sap.m.Button('saveBotBtn', {
                  text: 'Save',
                  visible: ctx.canWrite(),
                  press: async () => {
                    clearError();
                    try {
                      await ctx.api.updateBot(botId, { name: nameInput.getValue() });
                      page.setTitle(`${nameInput.getValue()} (${bot.type})`);
                    } catch (err: any) {
                      showError(err.message);
                    }
                  },
                }).addStyleClass('sapUiTinyMarginBegin'),
                new sap.m.Text('botIdText', { text: `id: ${bot.id}` }).addStyleClass('sapUiSmallMarginBegin'),
              ],
            }),
          ],
        }),
        flowPanel,
        new sap.m.Panel({
          headerText: 'Channels',
          content: [
            bindingsList,
            new sap.m.HBox({
              visible: ctx.canWrite(),
              alignItems: 'Center',
              items: [
                bindChannel,
                bindKey.addStyleClass('sapUiTinyMarginBegin'),
                bindValue.addStyleClass('sapUiTinyMarginBegin'),
                new sap.m.Button('bindBtn', {
                  text: 'Bind channel',
                  press: async () => {
                    clearError();
                    try {
                      await ctx.api.bind(botId, bindChannel.getSelectedKey(), {
                        [bindKey.getValue()]: bindValue.getValue(),
                      });
                      bindValue.setValue('');
                      refreshBindings();
                    } catch (err: any) {
                      showError(err.message);
                    }
                  },
                }).addStyleClass('sapUiTinyMarginBegin'),
              ],
            }),
          ],
        }),
      ],
    });

    await Promise.all([refreshBindings(), refreshVersions()]);
    return page;
  }

  return { create };
});
