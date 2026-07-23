# Developer Guide: Authoring Flow Definitions

A flow bot's behavior is one JSON document — a directed graph of nodes. Change
the JSON, publish, and behavior changes with zero code (R-24). The document
lives at `config.flow` on the bot and is validated on every publish; an invalid
flow is rejected with a specific error and never goes live (R-25).

## Document shape

```json
{
  "flow_id": "faq",
  "version": 1,
  "start": "menu",
  "nodes": { "<node-id>": { "type": "…", … } }
}
```

`start` must name an existing node. Every `next`/branch target must too — the
validator names the exact path of any dangling reference.

## Node types

| Type | What it does | Fields |
|------|--------------|--------|
| `prompt` | Sends text + options, waits for the reply | `text`, `options[]`, `invalid_message?` |
| `message` | Sends text, advances immediately | `text`, `next` |
| `integration` | Calls an external API and branches on the result (R-28) | `url`, `method?` (GET/POST), `timeout_ms?`, `save_as?`, `branch?`, `on_success`, `on_failure` |
| `handoff` | Escalates to a human agent (R-30); terminal for the bot | `text?` |
| `end` | Ends the conversation, clears the session | `text?` |

### Prompt options

```json
{ "id": "pricing", "label": "Pricing", "match": ["1", "pricing"], "next": "pricing" }
```

An option is selected by button press (`id`) or case-insensitive text match
against `match`. Unmatched input replays `invalid_message` (or the prompt text)
and stays on the node — and is logged for review (R-34). On channels without
buttons, options render as a numbered list, so include the number in `match`.

### Integration nodes

The response JSON is stored under `save_as` and available to templating.
`branch.field` reads a field from the response; its value picks a node from
`branch.cases`, else `branch.default`. **Timeout, non-2xx, or malformed JSON
route to `on_failure`** — a flow with an integration node must always design
that branch (R-29); the conversation never crashes.

### Templating

Any `text` can interpolate saved integration data:
`"Order {{order.id}} is {{order.status}}."` Unknown paths render as empty
strings.

## Worked example

`docs/examples/faq-flow.json` uses every node type. The test
`tests/unit/docs/docs.test.ts` runs it through the real validator — if this
guide's example ever breaks, the build fails (R-53).

## Validation errors you will meet

- `start: node "X" does not exist`
- `nodes.menu.options.pricing.next: node "X" does not exist`
- `nodes.menu: duplicate option id "pricing"`
- `nodes.lookup.branch.cases.shipped: node "X" does not exist`
- Structural errors carry the offending path, e.g. `nodes.menu.options: Too small`
