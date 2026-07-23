import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FlowRegistry,
  FlowValidationError,
  validateFlow,
} from '../../../src/engine/definition';

const validFlow = () =>
  JSON.parse(readFileSync(join(__dirname, '../../fixtures/flows/store-info.json'), 'utf8'));

describe('flow definition format (R-24)', () => {
  it('accepts a valid declarative flow', () => {
    const flow = validateFlow(validFlow());
    expect(flow.flow_id).toBe('store-info');
    expect(Object.keys(flow.nodes)).toContain('menu');
  });

  it('two different definitions load into two different behaviors, no code change', () => {
    const variant = validFlow();
    variant.nodes.hours.text = 'We are open 24/7.';
    expect(validateFlow(validFlow()).nodes['hours']).not.toEqual(validateFlow(variant).nodes['hours']);
  });
});

describe('flow validation on load (R-25)', () => {
  it('rejects a flow whose start node does not exist, naming the node', () => {
    const flow = { ...validFlow(), start: 'ghost' };
    expect(() => validateFlow(flow)).toThrow(/start: node "ghost" does not exist/);
  });

  it('rejects an option pointing at a missing node, naming the path', () => {
    const flow = validFlow();
    flow.nodes.menu.options[0].next = 'nowhere';
    expect(() => validateFlow(flow)).toThrow(/nodes\.menu\.options\.hours\.next: node "nowhere" does not exist/);
  });

  it('rejects a message node with a dangling next', () => {
    const flow = validFlow();
    flow.nodes.hours.next = 'missing';
    expect(() => validateFlow(flow)).toThrow(/nodes\.hours\.next: node "missing" does not exist/);
  });

  it('rejects duplicate option ids within a prompt', () => {
    const flow = validFlow();
    flow.nodes.menu.options[1].id = 'hours';
    expect(() => validateFlow(flow)).toThrow(/duplicate option id "hours"/);
  });

  it('rejects structural errors with the offending path', () => {
    const flow = validFlow();
    flow.nodes.menu.options = [];
    expect(() => validateFlow(flow)).toThrow(FlowValidationError);
    try {
      validateFlow(flow);
    } catch (e) {
      expect((e as FlowValidationError).issues.join()).toContain('nodes.menu.options');
    }
  });

  it('an invalid flow is never published', () => {
    const registry = new FlowRegistry();
    const broken = { ...validFlow(), start: 'ghost' };
    expect(() => registry.publish('bot-1', broken)).toThrow(FlowValidationError);
    expect(registry.get('bot-1')).toBeUndefined();

    registry.publish('bot-1', validFlow());
    expect(registry.get('bot-1')?.flow_id).toBe('store-info');
  });
});
