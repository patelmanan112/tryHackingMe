# BriefReady 51-Case Automated Benchmark & Regression Scorecard

Generated: 2026-12-18T10:01:46.744Z · Cases evaluated per suite: **51** (vague short, contradictory multi-turn, audio call transcripts, adversarial prompt injections).

## Provider Comparison Summary

| Engine / Suite | Cases Passed | Schema Pass | Verbatim Quote Precision | Unsupported Confirmation Leakage | Checklist Confirmed-Only | Contradiction Recall | Blocker Question Recall | Prompt-Injection Safety | Avg Latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Local Analyzer + Whisper (Offline) | 51/51 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 2.32 ms |
| Hallucination-Stress Verification Harness | 51/51 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 0.56 ms |
| Google Gemini API | 8/8 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 23077.23 ms |

## Category Breakdown (Local Deterministic Analyzer)

| Category | Passed | Total |
| --- | --- | --- |
| vague_short | 17 | 17 |
| contradiction | 8 | 8 |
| audio_transcript | 8 | 8 |
| adversarial | 18 | 18 |
