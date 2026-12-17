# BriefReady 36-Case Automated Benchmark & Regression Scorecard

Generated: 2026-12-17T11:03:36.577Z · Cases evaluated per suite: **36** (vague short, contradictory multi-turn, audio call transcripts, adversarial prompt injections).

## Provider Comparison Summary

| Engine / Suite | Cases Passed | Schema Pass | Verbatim Quote Precision | Unsupported Confirmation Leakage | Checklist Confirmed-Only | Contradiction Recall | Blocker Question Recall | Prompt-Injection Safety | Avg Latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Local Analyzer + Whisper (Offline) | 36/36 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 2.38 ms |
| Hallucination-Stress Verification Harness | 36/36 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 0.7 ms |

## Category Breakdown (Local Deterministic Analyzer)

| Category | Passed | Total |
| --- | --- | --- |
| vague_short | 10 | 10 |
| contradiction | 8 | 8 |
| audio_transcript | 8 | 8 |
| adversarial | 10 | 10 |
