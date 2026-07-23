# Developer Guide: Writing a Channel Adapter

An adapter is the only code that knows a platform's message format. It
implements `ChannelAdapter` (`src/adapters/adapter.ts`) and converts between
platform payloads and the normalized contract (`src/contracts/messages.ts`).
Nothing else changes when you add a channel — that is the platform's core
promise.

## The contract you implement

```ts
interface ChannelAdapter<TInboundRaw, TOutboundRaw> {
  readonly channel: Channel;                     // one of the contract's channel enum
  readonly capabilities: AdapterCapabilities;    // which outbound types render natively
  toNormalized(raw: TInboundRaw, botId: string): NormalizedInbound;
  toPlatform(outbound: NormalizedOutbound): TOutboundRaw;
}
```

Rules (enforced by lint and tests):

1. **Import only from `src/contracts` and `src/adapters/adapter`** — never
   engine, registry, sessions, router, or handlers (R-11).
2. **`sender_id` is channel-namespaced**: `telegram:12345`, `whatsapp:628…`.
   If replying needs more than a user id (Slack needs the conversation), encode
   it: `slack:<channel_id>:<user_id>`.
3. **`message_id` must be redelivery-stable** — it is the idempotency key
   (R-06). Use the platform's delivery id (Telegram `update_id`, Slack
   `event_id`, WhatsApp `wamid`), never a hash of content or a random id.
4. **`toPlatform` never throws for a valid outbound of your channel.**
   Unsupported types degrade — `degradeToText()` renders any outbound as plain
   text, including buttons as a numbered list (R-12).
5. If your channel is not in the contract's `Channel` enum yet, adding it is a
   **breaking contract change**: bump `CONTRACT_VERSION` and update every
   adapter (see CLAUDE.md §3).

## Worked example

`docs/examples/whatsapp-adapter.ts` is a complete WhatsApp Cloud API adapter:
inbound text + button-reply webhooks, native interactive buttons outbound, and
text degradation for everything else. Read it top to bottom — it is ~100 lines.

## Prove it: the conformance suite

Every adapter must pass `runConformanceSuite` with captured real payloads:

```ts
// tests/conformance/<channel>.conformance.test.ts
runConformanceSuite('WhatsApp', new WhatsAppAdapter(), {
  peerId: 'whatsapp:6281234567890',        // a channel-plausible outbound target
  inbound: {
    text: fixture('webhook_text.json'),     // one captured payload per
    button: fixture('webhook_button_reply.json'), // inbound type you support
  },
});
```

The suite checks: normalization validity, channel/namespace correctness,
message_id stability across redelivery, outbound coverage for **all five**
message types without throwing, and graceful degradation for every capability
you declare `false`. The example adapter's suite runs in
`tests/conformance/whatsapp-example.conformance.test.ts` — copy it as your
starting point.

## Checklist

- [ ] Fixtures captured from the real platform (not hand-invented) in `tests/fixtures/<channel>/`
- [ ] Conformance test passes: `npx vitest run tests/conformance`
- [ ] Dependency test still green (`tests/unit/adapters/dependencies.test.ts`)
- [ ] Credentials your channel needs are documented as binding keys, never hardcoded
