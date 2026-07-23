import { WebAdapter } from '../../src/adapters/web/web';
import { runConformanceSuite } from './adapter-conformance';

runConformanceSuite('Web', new WebAdapter(), {
  peerId: 'web:u1',
  inbound: {
    text: { user: 'u1', id: 'm1', text: 'hello', timestamp: '2026-07-23T10:00:00.000Z' },
    button: { user: 'u1', id: 'm2', button_id: 'hours', timestamp: '2026-07-23T10:00:01.000Z' },
  },
});
