import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TelegramAdapter } from '../../src/adapters/telegram/telegram';
import { runConformanceSuite } from './adapter-conformance';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/telegram', name), 'utf8'));

runConformanceSuite('Telegram', new TelegramAdapter(), {
  peerId: 'telegram:5512345678',
  inbound: {
    text: fixture('update_text.json'),
    image: fixture('update_photo.json'),
    button: fixture('update_callback_query.json'),
    location: fixture('update_location.json'),
    file: fixture('update_document.json'),
  },
});
