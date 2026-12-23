# Pip conversation preview

Local implementation for owner review; disabled by default. Camera is deferred.

## What it does

- Adds a phone-friendly notebook-style Talk to Pip panel across the Pip notebook tabs.
- Starts a WebRTC speech conversation after the gardener presses Talk to Pip and grants microphone permission. No camera request.
- Shows the selected notebook, transcript, pause microphone and End conversation controls.
- Delegates gardening questions to the existing authenticated `/api/pip/chat` path, retaining its garden context and AI usage checks.
- Stages a single supported task or planting proposal through existing action reviews. It does not directly mutate garden records from a model tool argument.
- Requires every review label, before value, after value and notebook name to occur in the completed spoken transcript, followed by completed audio playback, then a new user transcript exactly saying “save those changes.” Interrupting the review invalidates consent. The existing server checks the review revision and applies idempotently.
- Stops the microphone on garden, conversation or account change, page hide, connection failure, timeout or End conversation. A normal preview call closes after five minutes in the browser.

## Enable a trusted owner preview

Use the existing server-side OpenAI key. Do not put a key in browser code, a URL, the notebook or a committed file.

Set `PIP_VOICE_PREVIEW=true` and set `PIP_VOICE_PREVIEW_MEMBERS` to the exact signed-in owner member ID. An active Pip Pro account is required. The default model is `gpt-realtime-2.1-mini`, with `gpt-transcribe` input transcription and cedar voice. Deployment is a separate step and has not been performed.

First test the app directly over HTTPS. Wix must delegate microphone permission to its embedded app with an iframe `allow="microphone"` and compatible parent Permissions Policy before embedded voice can work. The backend permits the microphone only for `/pip.html` and `/pip` when the feature flag is on. Other pages remain blocked.

## Owner test

1. Open an owner-enabled notebook on your phone. Tap Talk to Pip and allow the microphone. Hear the greeting and check the transcript.
2. Ask “What needs my attention in this garden?” Compare the reply with actual saved tasks and plantings.
3. Ask a follow-up without repeating the garden name. Check that Pip remembers the conversation.
4. Request a simple task with an explicit date. Listen to the full proposed change. Say “yes.” Nothing should save. Request the proposal again, hear all details, then say “save those changes.” Verify exactly one task appears in the notebook.
5. Interrupt a proposal and correct its date. Pip must prepare a fresh review before saving. Check the notebook for unwanted duplicates.
6. Pause the microphone, then resume. End the conversation. Check the phone microphone indicator turns off.
7. Start again and switch gardens. The previous conversation should end immediately and should not write to the newly selected garden.
8. Repeat with typical garden noise and an earbud if normally used. Record misunderstood plant names, awkward pauses, interruptions and any incorrect values.
9. Test iPhone Safari and Android Chrome, then Wix embed separately. Leaving or locking the page ends the preview; background operation is not implemented.

## Limits before wider rollout

- Automated checks use a mock realtime provider and mock browser audio transport; they are not a real microphone, model-quality or outdoor usability test. No live voice API call has been verified in this checkout because no local OpenAI key is configured.
- Readback matching deliberately fails closed when the voice paraphrases values. Try a fresh proposal if consent cannot be established. Tune this only with recorded owner-test findings and stronger structured confirmation, not looser yes/no matching.
- Voice can review one supported task/planting proposal at a time. Other action types and multiple proposals require the existing notebook review UI. Natural-language planting extraction depends on the existing chat agent's capabilities; arbitrary notebook dictation is not implemented.
- Realtime voice charges are separate from existing text-chat usage accounting. Preview starts are limited to three per trusted member per hour per server process. The five-minute stop is client-enforced, not a billing or abuse boundary. Before wider access add server-side realtime call control, metering, durable shared limits, spend reporting and reconciliation.
- The local voice transcript disappears at the next call; delegated garden questions and answers follow existing chat storage. Raw audio is not stored by HydroPip; audio is transmitted to OpenAI during calls. Provider retention/settings must be reviewed before wider rollout.

## Validation

`npm run qa:voice` tests authenticated session gating, disabled AI, garden ownership, input limits, credential handling, startup limits and microphone policy using fictional data and a stub OpenAI endpoint.

`npm run qa:voice-ui` also loads the real signed-in notebook, then exercises a controlled browser fixture for phone sizing, audio-only capture, consent, interruption, idempotent tool delivery, scope cleanup and permission denial. The existing bundled Playwright module can be supplied via `PLAYWRIGHT_MODULE`.

Architecture follows the official OpenAI documentation for [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc) and [Realtime conversation tools](https://developers.openai.com/api/docs/guides/realtime-conversations). Speech API TTS models are nearing retirement, so this preview uses realtime speech rather than adding a new dependency on them.
