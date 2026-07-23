sap.ui.define(
  [
    'orbit/api',
    'orbit/pages/bots',
    'orbit/pages/detail',
    'orbit/pages/sandbox',
    'orbit/pages/analytics',
    'orbit/pages/inbox',
  ],
  function (ApiClient: any, BotsPage: any, DetailPage: any, SandboxPage: any, AnalyticsPage: any, InboxPage: any) {
    'use strict';

    const api = new ApiClient();
    const app = new sap.m.App('app');
    app.placeAt('content');

    const ctx: any = {
      api,
      app,
      role: 'viewer',
      canWrite: () => ctx.role !== 'viewer',
      openBot: async (botId: string) => {
        const existing = sap.ui.getCore().byId('botDetailPage');
        if (existing) {
          app.removePage(existing);
          existing.destroy();
        }
        const page = await DetailPage.create(ctx, botId);
        app.addPage(page);
        app.to('botDetailPage');
      },
      toPage: (id: string) => app.to(id),
      signOut: () => {
        api.key = null;
        window.location.reload();
      },
    };

    function showLogin(): void {
      const error = new sap.m.MessageStrip('loginError', { type: 'Error', visible: false });
      const signIn = async () => {
        api.key = (sap.ui.getCore().byId('apiKeyInput') as any).getValue();
        try {
          const me = await api.me();
          ctx.role = me.role;
          buildMain();
        } catch (err: any) {
          error.setText(err.message === 'unauthorized' ? 'Invalid API key.' : err.message);
          error.setVisible(true);
        }
      };
      const page = new sap.m.Page('loginPage', {
        title: 'Orbit — Sign in',
        content: [
          new sap.m.VBox({
            alignItems: 'Center',
            items: [
              new sap.m.Label({ text: 'Management API key', labelFor: 'apiKeyInput' }),
              new sap.m.Input('apiKeyInput', { width: '20rem', submit: signIn }),
              new sap.m.Button('signInBtn', { text: 'Sign in', type: 'Emphasized', press: signIn }),
              error,
            ],
          }).addStyleClass('sapUiMediumMargin'),
        ],
      });
      app.addPage(page);
      app.to('loginPage');
    }

    function buildMain(): void {
      app.addPage(BotsPage.create(ctx));
      app.addPage(SandboxPage.create(ctx));
      app.addPage(AnalyticsPage.create(ctx));
      app.addPage(InboxPage.create(ctx));
      app.to('botsPage');
    }

    (async () => {
      if (!api.key) return showLogin();
      try {
        const me = await api.me();
        ctx.role = me.role;
        buildMain();
      } catch {
        showLogin();
      }
    })();
  },
);
