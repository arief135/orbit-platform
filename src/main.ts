import { createTelemetry } from './ops/telemetry';
import { buildApp } from './registry/api';
import { openDatabase } from './registry/db';

const {
  ORBIT_DB_PATH = 'orbit.db',
  ORBIT_API_KEYS = '',
  ORBIT_CREDENTIAL_SECRET = '',
  PORT = '3000',
} = process.env;

if (!ORBIT_API_KEYS || !ORBIT_CREDENTIAL_SECRET) {
  console.error('Set ORBIT_API_KEYS (comma-separated) and ORBIT_CREDENTIAL_SECRET to run.');
  process.exit(1);
}

const telemetry = createTelemetry();
const app = buildApp({
  db: openDatabase(ORBIT_DB_PATH),
  apiKeys: ORBIT_API_KEYS.split(',').filter(Boolean),
  credentialSecret: ORBIT_CREDENTIAL_SECRET,
  metrics: telemetry.metrics,
});

app.listen({ port: Number(PORT), host: '127.0.0.1' }).then((address) => {
  console.log(`orbit management API listening on ${address}`);
});
