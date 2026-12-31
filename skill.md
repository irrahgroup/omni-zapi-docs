---
name: omni-z-api
description: Build or debug an integration with Omni Z-API, the multi-channel messaging API (WhatsApp Official and WhatsApp Web, Instagram, Messenger, Telegram). Use to pick the right credential (Secret Key, OAuth app or product MCP), send messages, receive and verify webhooks, build OAuth apps, or handle API errors.
metadata:
  docs: "https://developer.omni.z-api.io"
---

# Omni Z-API

Every link below points to the English docs. The Portuguese page is the same path without `/en`, the Spanish one uses `/es`. Append `.md` to any page URL to get its Markdown. Full index: https://developer.omni.z-api.io/llms.txt. The whole Omni API in one OpenAPI 3.1 file: https://developer.omni.z-api.io/openapi.json. Lovable or Supabase Edge Functions app: https://developer.omni.z-api.io/en/lovable-supabase

## Hosts (production)

| What | Host |
|---|---|
| Omni API | `https://api.omni.z-api.io` (most routes start with `/v1/...`; WhatsApp Official templates and flows are `/whatsapp/...`, without `/v1`. Always use the full path shown on each page) |
| OAuth server | `https://auth.omni.z-api.io` |
| Z-API Compatibility | `https://zapi.omni.z-api.io` |
| Product MCP server (acts in a workspace) | `https://mcp.omni.z-api.io/mcp` |
| Docs MCP server (reads these docs only) | `https://developer.omni.z-api.io/mcp` |
| Dashboard | `https://app.omni.z-api.io` |

## 1. Choose how to authenticate

| Situation | Use | Page |
|---|---|---|
| Your own backend calls the API for your own workspace | **Secret Key**: `Authorization: Bearer <secret-key>`, backend only, never in a frontend. Create one key per integration, restricted to the permissions it needs | https://developer.omni.z-api.io/en/authentication |
| Your product acts in other customers' workspaces (CRM, helpdesk) | **OAuth app**: authorization code with PKCE, the customer picks the workspace and one channel | https://developer.omni.z-api.io/en/apps/introduction |
| An AI assistant (Claude, ChatGPT, Cursor, VS Code, n8n) works in a workspace | **Product MCP server**, signed in with the user's account. An app token does not work there, and the MCP token does not work on the API | https://developer.omni.z-api.io/en/security/mcp |
| Channel connection inside your frontend | **Public Key** with the `@omnizapi/connect` SDK. It does not authenticate API calls | https://developer.omni.z-api.io/en/channels/connect-channel |

- The channel token is not a Secret Key: sent as `Authorization`, the Omni API refuses it with `401`.
- A restricted key without the route permission gets `403` with `"error": "credential_scope_denied"` and the missing permission in `scope`.

## 2. Send a message

```bash
curl -X POST "https://api.omni.z-api.io/v1/channels/$CHANNEL_ID/messages" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"recipient":{"identifier":"5511999999999"},
       "content":{"type":"TEXT","body":{"message":"Hello"}}}'
```

- Success: `200` with `{"messageId": "<32 uppercase hex>"}`. The same value arrives in webhooks as `message._id`.
- `$TOKEN` is the Secret Key or an OAuth app access token (scope `messages:send`).
- On Meta Cloud API (WhatsApp Official), a free-form message only goes out inside the 24-hour window; outside it, send an approved template (`content.type` `TEMPLATE`): https://developer.omni.z-api.io/en/conversation-window
- What each channel accepts, type by type: https://developer.omni.z-api.io/en/channels/message-support
- Types, per-type routes (`/send-text`, `/send-image`...) and send errors: https://developer.omni.z-api.io/en/messages/introduction
- Media by URL must be `https` on port 443, public, and the final address (no redirect).

Already have code that calls Z-API? The Z-API Compatibility layer keeps the Z-API paths and bodies; change the base URL to `https://zapi.omni.z-api.io` and send the Secret Key as `Authorization: Bearer`. It serves only WhatsApp Official and WhatsApp Web channels: https://developer.omni.z-api.io/en/z-api/introduction

Pages under `/z-api/` (titles start with "Z-API · ") belong to this layer; for a new integration, use the Omni API pages.

## 3. Receive webhooks

1. Create the webhook with `signing: true`: `POST /v1/channels/{channelId}/webhooks` with `url` and `events`. The `secret` comes only in that response. https://developer.omni.z-api.io/en/webhooks/create-webhook
2. Verify `x-webhook-signature` (`t=<unix>,v1=<hex>`): HMAC-SHA256 over `t`, `topic`, `partition`, `offset` (the last three from `x-idempotency-key`) and the raw body, joined by `\n`. Decompress gzip first. Compare in constant time. https://developer.omni.z-api.io/en/webhooks/signature
3. Answer `2xx` within 5 seconds and process later. `408`, `429`, `5xx`, timeout and connection errors are retried; any other `4xx` ends the delivery. https://developer.omni.z-api.io/en/webhooks/delivery
4. Dedupe by `x-webhook-delivery-id`. Arrival order is not guaranteed.
5. Every `PATCH` with `signing: true` rotates the secret. Omit `signing` to keep it.

## 4. Idempotency

- OAuth token (app or service account): write routes accept `Idempotency-Key` (8 to 128 characters of `A-Z a-z 0-9 . _ : -`). Repeating the same request with the same key within 24 hours returns the stored response with `Idempotent-Replayed: true`, and the message is not sent again. Same key with a different body: `422` `idempotency_key_reused`; still running: `409` `idempotency_in_progress` with `Retry-After: 1`. https://developer.omni.z-api.io/en/messages/introduction#resending-without-duplicates
- Secret Key: `Idempotency-Key` is ignored, and every retry is a new send. There is no duplicate protection; if your system must retry sends automatically, use an OAuth token.
- Webhooks: `x-idempotency-key` is the same in every attempt of a delivery.

## 5. OAuth apps

| Step | What to do | Page |
|---|---|---|
| Create | In My apps, create the app and store `client_id` and `client_secret` on the server | https://developer.omni.z-api.io/en/apps/introduction |
| Authorize | Redirect to `https://auth.omni.z-api.io/oauth2/authorize` with `code_challenge_method=S256`, a new `state`, and `resource=https://api.omni.z-api.io`. On return, check `state` and `iss` | https://developer.omni.z-api.io/en/apps/authorization |
| Token | `POST https://auth.omni.z-api.io/oauth2/token`. The access token lasts 600 s; the refresh token rotates. Use the `scope` and `instance_ids` from the response | https://developer.omni.z-api.io/en/apps/authorization |
| Call the API | `Authorization: Bearer <access_token>` on `https://api.omni.z-api.io`, with the full path of each route (`/v1/...`, or `/whatsapp/...` for templates and flows). Each route needs a scope; some routes (create or delete channels, write webhooks, billing) are closed to apps | https://developer.omni.z-api.io/en/apps/reference |
| Events | One `https` events URL per app, set in My apps. Verify with the `whsec_` secret (same scheme as webhooks) and dedupe by `x-idempotency-key` | https://developer.omni.z-api.io/en/apps/events |
| Pending setup | `POST https://auth.omni.z-api.io/oauth2/setup` with `status=pending` or `status=complete` | https://developer.omni.z-api.io/en/apps/setup-status |
| Publish | Release the version, then submit for review (store or link only) | https://developer.omni.z-api.io/en/apps/publish |

By default the workspace App rules only allow `channels:read`, `templates:read` and `flows:read`. A token without `messages:send` cannot send until a workspace admin raises that ceiling.

## 6. Common errors

Handle errors by the fields below, never by the `message` text, which can change.

| Response | Meaning | What to do |
|---|---|---|
| `401` `"error": "Authorization invalid"` | Secret Key missing, wrong format (e.g. the channel token or the Public Key), revoked or expired | Send a valid Secret Key |
| `403` `"error": "credential_scope_denied"` | Restricted Secret Key without the route permission (`scope`) | Grant the permission in Security > API keys |
| `401` `"error": "invalid_token"` | OAuth token expired, revoked or invalid | Refresh; if that fails, ask for a new authorization |
| `403` `"error": "insufficient_scope"` | OAuth token lacks the scope in `WWW-Authenticate` | Request a new authorization with that scope |
| `429` `"error": "send_limit_exceeded"` | Daily send cap of the OAuth connection | Wait for `Retry-After` (00:00 UTC) |
| `422` `code` `BUSINESS_RULE_VIOLATION`, `subCode` `CHANNEL_DISCONNECTED` | Channel not connected; nothing was sent | Reconnect the channel and send again |
| `422` `subCode` `UNSUPPORTED_CHANNEL_TYPE` or `TEMPLATE_NOT_SUPPORTED` | The channel does not accept that type | Check what each channel accepts |

All documented codes, with what to do for each: https://developer.omni.z-api.io/en/errors. Rate and daily limits: https://developer.omni.z-api.io/en/limits

Sources: https://developer.omni.z-api.io/en/authentication, https://developer.omni.z-api.io/en/messages/introduction#send-errors, https://developer.omni.z-api.io/en/apps/reference#errors
