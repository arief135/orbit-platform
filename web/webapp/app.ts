import ApiClient from './api.js';
import { create as createBotsPage } from './pages/bots.js';
import { create as createDetailPage } from './pages/detail.js';
import { create as createSandboxPage } from './pages/sandbox.js';
import { create as createAnalyticsPage } from './pages/analytics.js';
import { create as createInboxPage } from './pages/inbox.js';

export function bootstrapDashboard(app: any): void {
  const api = new ApiClient();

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
      const page = await createDetailPage(ctx, botId);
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
      title: 'Orbit - Sign in',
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
    app.addPage(createBotsPage(ctx));
    app.addPage(createSandboxPage(ctx));
    app.addPage(createAnalyticsPage(ctx));
    app.addPage(createInboxPage(ctx));
    app.to('botsPage');
  }

  void (async () => {
    if (!api.key) return showLogin();
    try {
      const me = await api.me();
      ctx.role = me.role;
      buildMain();
    } catch {
      showLogin();
    }
  })();
}
