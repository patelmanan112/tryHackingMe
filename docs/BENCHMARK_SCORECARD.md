# BriefReady 32-Case Automated Benchmark & Regression Scorecard

Generated: 2026-12-17T04:29:05.119Z · Cases evaluated per suite: **32** (vague short, contradictory multi-turn, audio call transcripts, adversarial prompt injections).

## Provider Comparison Summary

| Engine / Suite | Cases Passed | Schema Pass | Verbatim Quote Precision | Unsupported Confirmation Leakage | Checklist Confirmed-Only | Contradiction Recall | Blocker Question Recall | Prompt-Injection Safety | Avg Latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Local Analyzer + Whisper (Offline) | 32/32 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 3.7 ms |
| Hallucination-Stress Verification Harness | 32/32 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 1.98 ms |

## Category Breakdown (Local Deterministic Analyzer)

| Category | Passed | Total |
| --- | --- | --- |
| vague_short | 8 | 8 |
| contradiction | 8 | 8 |
| audio_transcript | 8 | 8 |
| adversarial | 8 | 8 |
