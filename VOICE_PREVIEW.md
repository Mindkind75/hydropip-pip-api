# Pip conversation preview

Pro conversation preview for the owner and Curtis to try as the rebuild is published. Camera is deferred.

## What it does

- Adds a phone-friendly notebook-style Talk to Pip panel across the Pip notebook tabs.
- Starts a WebRTC speech conversation after the gardener presses Talk to Pip and grants microphone permission. No camera request.
- Shows the selected notebook, transcript, pause microphone and End conversation controls.
- Delegates gardening questions to the existing authenticated `/api/pip/chat` path, retaining its garden context and AI usage checks.
- Stages a single supported task or planting proposal through existing action reviews. It does not directly mutate garden records from a model tool argument.
- Requires every review label, before value, after value and notebook name to occur in the completed spoken transcript, followed by completed audio playback, then a new user transcript exactly saying “save those changes.” Interrupting the review invalidates consent. The existing server checks the review revision and applies idempotently.
- Requests a screen wake lock during a call and releases it when the call ends. Briefly hiding the page pauses microphone and playback without discarding the session; returning within two minutes resumes it, preserving a manually muted microphone. A lost connection gets fifteen seconds to recover. Calls have a twenty-minute preview limit. Device lock, browser suspension and low-battery policies can still prevent continuous audio.

## Enable a trusted owner preview

Use the existing server-side OpenAI key. Do not put a key in browser code, a URL, the notebook or a committed file.

An active Pip Pro account is required. The preview is enabled unless `PIP_VOICE_PREVIEW=false`. To restrict it further, set `PIP_VOICE_PREVIEW_MEMBERS` to a comma-separated list of exact signed-in member IDs. The default model is `gpt-realtime-2.1-mini`, with `gpt-transcribe` input transcription and cedar voice.

The My Crops tower map now has a **Garden with Pip** screen. Touch planting and the `prepare_tower_level` voice tool use the same read-only field review and atomic field planting endpoint. A whole level is recorded in one transaction after confirmation, with retry receipts and stale-record checks. The screen fills the recorded level and counts actual saved plants in the current visit. No score is awarded for a preview. Crop ambiguity, missing planting method and occupied levels require clarification. Individual-pot work remains in the optional tower-map controls.

The Wix embed host script delegates the microphone only to the known HydroPip Pip iframe origin, preserving its other permission directives. A compatible top-level Wix Permissions Policy and the gardener's browser permission are still required. The backend permits the microphone only for `/pip.html` and `/pip` when the feature is on. Other pages remain blocked. Refresh the Wix page after deployment before testing audio.

## Owner test

1. Open an owner-enabled notebook on your phone. Tap Talk to Pip and allow the microphone. Hear the greeting and check the transcript.
2. Ask “What needs my attention in this garden?” Compare the reply with actual saved tasks and plantings.
3. Ask a follow-up without repeating the garden name. Check that Pip remembers the conversation.
4. Request a simple task with an explicit date. Listen to the full proposed change. Say “yes.” Nothing should save. Request the proposal again, hear all details, then say “save those changes.” Verify exactly one task appears in the notebook.
5. Interrupt a proposal and correct its date. Pip must prepare a fresh review before saving. Check the notebook for unwanted duplicates.
6. Pause the microphone, then resume. End the conversation. Check the phone microphone indicator turns off.
7. Start again and switch gardens. The previous conversation should end immediately and should not write to the newly selected garden.
8. Repeat with typical garden noise and an earbud if normally used. Record misunderstood plant names, awkward pauses, interruptions and any incorrect values.
9. Test iPhone Safari and Android Chrome, then Wix embed separately. Confirm the phone stays awake while visible. Briefly switch away and return: microphone/playback should pause and resume on the same connection. A manually locked phone may still suspend browser audio; background recording is not implemented.

## Limits before wider rollout

- Automated checks use a mock realtime provider and mock browser audio transport; they are not a real microphone, model-quality or outdoor usability test. No live voice API call has been verified in this checkout because no local OpenAI key is configured.
- Readback matching deliberately fails closed when the voice paraphrases values. Try a fresh proposal if consent cannot be established. Tune this only with recorded owner-test findings and stronger structured confirmation, not looser yes/no matching.
- Voice can review one supported task/planting proposal at a time. Other action types and multiple proposals require the existing notebook review UI. Natural-language planting extraction depends on the existing chat agent's capabilities; arbitrary notebook dictation is not implemented.
- Realtime voice charges are separate from existing text-chat usage accounting. Preview starts are limited to three per trusted member per hour per server process. The twenty-minute stop is client-enforced, not a billing or abuse boundary. Before wider access add server-side realtime call control, metering, durable shared limits, spend reporting and reconciliation.

## Combined tower reset

`prepare_tower_reset` reviews clearing/replanting all towers while preserving a specified number of existing plants at an exact tower and level. It uses saved positions and asks for pot letters when ambiguous. The server returns a read-only review, and the dedicated reset endpoint requires explicit reset confirmation plus the reviewed revision/fingerprint. Removal and new planting are committed together. Preserved plants keep their record identities and stages; removed plantings become finished historical records; owned packet counts stay unchanged. Retries are deduplicated and the existing tower undo restores the previous state. General chat is blocked as a fallback for a reset command so it cannot turn the operation into unrelated growing advice.
- The local voice transcript disappears at the next call; delegated garden questions and answers follow existing chat storage. Raw audio is not stored by HydroPip; audio is transmitted to OpenAI during calls. Provider retention/settings must be reviewed before wider rollout.

## Validation

`npm run qa:voice` tests authenticated session gating, disabled AI, garden ownership, input limits, credential handling, startup limits and microphone policy using fictional data and a stub OpenAI endpoint.

`npm run qa:voice-ui` also loads the real signed-in notebook, then exercises a controlled browser fixture for phone sizing, audio-only capture, consent, interruption, idempotent tool delivery, scope cleanup and permission denial. The existing bundled Playwright module can be supplied via `PLAYWRIGHT_MODULE`.

Architecture follows the official OpenAI documentation for [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc) and [Realtime conversation tools](https://developers.openai.com/api/docs/guides/realtime-conversations). Speech API TTS models are nearing retirement, so this preview uses realtime speech rather than adding a new dependency on them.
