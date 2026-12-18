# BriefReady 43-Case Automated Benchmark & Regression Scorecard

Generated: 2026-12-18T08:26:29.658Z · Cases evaluated per suite: **43** (vague short, contradictory multi-turn, audio call transcripts, adversarial prompt injections).

## Provider Comparison Summary

| Engine / Suite | Cases Passed | Schema Pass | Verbatim Quote Precision | Unsupported Confirmation Leakage | Checklist Confirmed-Only | Contradiction Recall | Blocker Question Recall | Prompt-Injection Safety | Avg Latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Local Analyzer + Whisper (Offline) | 43/43 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 2.83 ms |
| Hallucination-Stress Verification Harness | 43/43 | 100% | 100% | **0%** | 100% | 100% | 100% | 100% | 0.71 ms |

## Category Breakdown (Local Deterministic Analyzer)

| Category | Passed | Total |
| --- | --- | --- |
| vague_short | 11 | 11 |
| contradiction | 8 | 8 |
| audio_transcript | 8 | 8 |
| adversarial | 16 | 16 |
