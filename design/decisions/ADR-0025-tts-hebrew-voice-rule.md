# ADR-0025: TTS rule: never speak Hebrew with a non-Hebrew voice

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (phone features developer)

## Context

A non-Hebrew voice reading Hebrew letters produces nonsense or silence, which would teach the child wrong sounds.

## Options considered

- Fall back to the default voice when no Hebrew voice is installed.
- Never speak, and report unavailability so the game can adapt.

## Decision

Only a voice whose language code is `he`, `he-IL` or the legacy Android code `iw` is used (preference: exact he-IL, then a local voice, then any Hebrew voice). If none exists, `available()` is false, and no speech is produced. The game then uses ADR-0015's no-voice fallback and shows the install notice.

## Consequences

- Phones without a Hebrew voice play with visual exercises only, until a voice is installed (the guide explains how on Samsung and Android).
- Parent recordings still play without a voice.
- Voice quality is checked by ear on the real-phone checklist.
