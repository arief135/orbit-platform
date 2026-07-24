import { bootstrapDashboard } from './app.js';

function boot(): void {
  const app = new sap.m.App('app');
  app.placeAt('content');
  bootstrapDashboard(app);
}

if (sap.ui.getCore().isInitialized()) boot();
else sap.ui.getCore().attachInit(boot);
