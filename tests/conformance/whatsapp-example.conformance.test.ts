import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WhatsAppAdapter } from '../../docs/examples/whatsapp-adapter';
import { runConformanceSuite } from './adapter-conformance';

/** The adapter guide's worked example must pass the same bar as shipped adapters (R-52). */
const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/whatsapp', name), 'utf8'));

runConformanceSuite('WhatsApp (docs example)', new WhatsAppAdapter(), {
  peerId: 'whatsapp:6281234567890',
  inbound: {
    text: fixture('webhook_text.json'),
    button: fixture('webhook_button_reply.json'),
  },
});
