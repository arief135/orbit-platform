import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SlackAdapter } from '../../src/adapters/slack/slack';
import { runConformanceSuite } from './adapter-conformance';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/slack', name), 'utf8'));

runConformanceSuite('Slack', new SlackAdapter(), {
  peerId: 'slack:D024BE91L:U2147483697',
  inbound: {
    text: fixture('event_message.json'),
    button: fixture('block_actions.json'),
    file: fixture('event_file_share.json'),
  },
});
