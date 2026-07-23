# Orbit Dashboard — User Guide

This guide walks you from zero to a working bot answering in the sandbox. No
coding required.

## 1. Sign in

Open the dashboard URL your administrator gave you and paste your API key into
**Management API key**, then press **Sign in**. What you can do depends on your
role: viewers see everything but can change nothing; editors manage the bots
they've been given; admins manage everything.

## 2. Create a bot

On the **Bots** page press **Add bot**, give it a name, and keep the type
`flow` (choose `webhook` only if a developer runs the bot's logic on their own
server). The new bot appears in the list — click its row to open it.

## 3. Give it a flow

In **Flow definition**, paste your conversation as JSON (start from
`docs/examples/faq-flow.json`, or see the flow guide). Press **Save draft** —
drafts never affect live users. Press **Publish** to make it live; if anything
is wrong, the exact problem appears in red and nothing changes. Every publish
appears in **Versions** — press **Roll back** to return to the previous one.

## 4. Bind a channel

In **Channels**, pick the channel, enter the credential name and its secret
value (for Telegram: `bot_token` and the token from @BotFather), and press
**Bind channel**. The secret is stored encrypted; the list only ever shows the
masked tail (`****1234`) — nobody can read it back, including you.

## 5. Test it in the sandbox

Press **Sandbox** in the header, choose your bot, and chat. This is the real
bot — same flow, same sessions — with no messaging platform involved. Buttons
render as buttons; anything you type that the flow doesn't understand triggers
its retry message (and shows up later in Analytics).

## 6. Watch it run

- **Analytics** — pick a bot, press **Load**: message volume, per-channel
  breakdown, where conversations stall, and every input the bot didn't
  understand.
- **Inbox** — conversations your flow escalated to a human. Click one, read
  the transcript, type a reply (**Send reply**) — the user receives it on
  whatever channel they wrote from. Press **Return to bot** when done and the
  bot takes over again.

That's the whole loop: create → publish → bind → sandbox → watch.
