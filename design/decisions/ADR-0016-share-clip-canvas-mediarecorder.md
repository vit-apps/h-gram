# ADR-0016: Share clip: canvas + audio MediaRecorder, MP4 preferred, share sheet

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

The child uses WhatsApp and video recording on the phone (concept section 2). Nothing may be uploaded by us.

## Options considered

Not recorded beyond the design in the plan.

## Decision

The island canvas is captured with `captureStream(30)` plus an audio track and recorded with MediaRecorder, preferring `video/mp4;codecs=avc1` and then `video/webm`. The clip is handed to the phone's share sheet (`navigator.canShare({ files })`), otherwise it is downloaded. Sharing is always the child's own action.

## Consequences

- MP4 plus WhatsApp on Android Chrome is a known risk with WebM or save-to-gallery as fallbacks (concept section 12). It is on the real-phone checklist.
- Audio in the clip depends on the audio context being unlocked (ADR-0026).
