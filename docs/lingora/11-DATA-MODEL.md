# 11 — Conceptual & Relational Data Model (PostgreSQL recommendation)

**`[DESIGN]` toàn bộ schema, không suy ra cơ sở dữ liệu sản phẩm tham khảo thật.** Dùng `uuid` PK, timestamps UTC, `deleted_at` soft-delete nơi cần sync. `JSONB` chỉ cho flexible metadata, không thay thế relation quan trọng.

## 1. Core identity and billing

| Table | Fields chủ yếu | Constraints |
|---|---|---|
| `users` | `id`, `email_hash`, `created_at`, `deleted_at` | email identifier unique theo verified provider |
| `user_preferences` | `user_id`, `ui_lang`, `native_lang`, `learning_lang`, `theme`, `feature_engine_json`, `version` | FK unique user |
| `devices` | `id`, `user_id`, `platform`, `device_label`, `last_seen_at`, `revoked_at` | unique installation ID/user |
| `auth_identities` | `id`, `user_id`, `issuer`, `subject` | unique issuer+subject |
| `subscriptions` | `id`, `user_id`, `tier`, `provider`, `external_ref`, `status`, `period_end` | webhook signature verified |
| `entitlements` | `user_id`, `capability`, `limit`, `period`, `valid_until` | unique user+capability+period |
| `usage_ledger` | `id`, `user_id`, `feature`, `period_key`, `units`, `operation_id`, `status` | unique operation_id |

## 2. Content & captions

| Table | Fields | Constraints / Index |
|---|---|---|
| `contents` | `id`, `kind`, `provider`, `external_id`, `canonical_url`, `title`, `source_lang`, `duration_ms`, `visibility` | unique kind+provider+external_id |
| `content_channels` | `id`, `provider`, `external_id`, `name`, `feed_url` | provider identity unique |
| `content_subscriptions` | `user_id`, `channel_id`, `created_at`, `unsubscribed_at` | unique active relationship |
| `caption_tracks` | `id`, `content_id`, `lang`, `source_type`, `version`, `status`, `owner_scope`, `created_at` | index content+lang |
| `caption_segments` | `id`, `track_id`, `ordinal`, `start_ms`, `end_ms`, `source_text`, `source_hash`, `word_timings_json` | unique track+ordinal; check start<end |
| `caption_translations` | `segment_id`, `target_lang`, `engine_id`, `prompt_version`, `text`, `status` | composite unique |
| `content_progress` | `user_id`, `content_id`, `last_position_ms`, `last_opened_at`, `revision` | unique user+content |
| `watch_later` | `user_id`, `content_id`, `created_at`, `deleted_at` | unique active pair |

## 3. Vocabulary & sentences

```mermaid
 erDiagram
  USERS ||--o{ VOCAB_ITEMS : owns
  VOCAB_ITEMS ||--o{ VOCAB_OCCURRENCES : used_in
  CONTENTS ||--o{ VOCAB_OCCURRENCES : source
  USERS ||--o{ SAVED_SENTENCES : owns
  USERS ||--o{ REVIEW_CARDS : reviews
  REVIEW_CARDS ||--o{ REVIEW_EVENTS : history
  CONTENTS ||--o{ SAVED_SENTENCES : contextual_source
```

| Table | Key fields | Semantics |
|---|---|---|
| `vocab_items` | `id, user_id, lemma, language, preferred_meaning, ipa, part_of_speech, status, created_at, deleted_at` | Unique per user+lang+normalized lemma (optionally senseId) |
| `vocab_occurrences` | `id, vocab_id, source_kind, content_id?, document_block_id?, source_url?, context_sentence, context_translation?, surface_form, timestamp_ms?, saved_at` | Many contexts per term |
| `saved_sentences` | `id, user_id, source_text, translated_text, src_lang, dst_lang, source_kind, source_ref?, time_ms?, anchor_json?, saved_at, deleted_at` | Hash dedup per user/source optionally |
| `tags`/`item_tags` | `id, user_id, name`; `tag_id, item_id, item_type` | Organize |
| `review_cards` | `id, user_id, item_kind, item_id, due_at, stability, difficulty, state, last_reviewed_at` | Due index `(user_id,due_at)` |
| `review_events` | `id, card_id, client_mutation_id, rating, occurred_at, received_at, previous_state_json, next_state_json` | Append-only/idempotent |

## 4. Practice & AI

| Table | Fields | Notes |
|---|---|---|
| `practice_sessions` | `id, user_id, mode, source_ref, started_at, ended_at, summary_json` | transient/public minimal history |
| `practice_attempts` | `id, session_id, segment_id, transcript?, score_json?, latency_ms` | raw audio stored separately only if consent |
| `ai_scenarios` | `id, user_id?, title, language, difficulty, roles_json, goal, visibility` | default vs custom |
| `ai_talk_sessions` | `id, user_id, scenario_id, status, started_at, ended_at, retain_transcript` | user delete policy |
| `ai_talk_turns` | `id, session_id, ordinal, role, text, evaluation_json, created_at` | default minimize retention |
| `ai_jobs` | `id, user_id, feature, resource_kind, resource_id, state, stage, progress_json, idempotency_key, error_code, created_at, finished_at` | unique user+key |
| `ai_operations` | `id, user_id, job_id?, engine, feature, tokens_in, tokens_out, billable_units, status` | quota audit |

## 5. PDF / Reader

| Table | Fields | Notes |
|---|---|---|
| `documents` | `id, user_id, title, mime, storage_key, sha256, page_count, status, lang, deleted_at` | private owner scope |
| `document_blocks` | `id, doc_id, page_no, order_no, block_kind, bbox_json, source_text, markdown, confidence` | index doc/page/order |
| `document_translations` | `block_id, dst_lang, engine, text, version` | unique version |
| `reading_progress` | `user_id, doc_id, block_id, scroll_offset, updated_at` | resume |
| `document_annotations` | `id, doc_id, block_id, user_id, text_range_json, note, created_at` | only owner |

## 6. Sync and history

- `client_mutations(id, user_id, device_id, type, entity_id, payload_hash, server_version, applied_at)` guarantees idempotency.
- `change_events(id, user_id, entity_type, entity_id, action, version, created_at)` supports cursor pull.
- `translation_history(id, user_id, source_kind, source_text_cipher?, target_text_cipher?, lang_pair, engine, created_at, deleted_at)` optional encrypted storage & retention.
- `user_consents(id,user_id,permission_kind,granted_at,revoked_at,notice_version)` tracks explicit consent.

## 7. Invariants / indexes

1. No `caption_segments` with `start_ms >= end_ms`, negative position, missing track.
2. Cannot access document/vocabulary item without `owner user_id` or explicit resource grant.
3. `usage_ledger.operation_id` globally unique; retries never double-charge.
4. `review_events.client_mutation_id` unique and applied once.
5. Translation/definition cache keyed with language & model version.
6. `deleted_at` propagation to storage lifecycle + sync tombstone.
7. Search indexes: trigram/FTS for title, vocab lemma, saved sentence; `(user_id,due_at)` for reviews; `(track_id,start_ms)` caption seek.
8. Sensitive text & keys encrypted at rest and excluded from analytics events.

## 8. Migration policy

Use additive migrations; API supports N-1 clients, data migrations chunked and reversible; reprocess AI results on version changes without overwriting user edits. Replace free-tier limits via entitlement tables, never DB constraints hardcoded `100/50`.
