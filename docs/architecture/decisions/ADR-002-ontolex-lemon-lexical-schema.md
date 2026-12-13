---
id: ADR-002
title: Shared OntoLex-Lemon Lexical Model & User Vocabulary Separation
type: adr
status: verified
owner: backend
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-002
related_docs:
  - FEAT-003
  - ADR-006
---

# ADR-002: Shared OntoLex-Lemon Lexical Model & User Vocabulary Separation

## 1. Decision Classification

- **Decision Origin**: `explicitly-documented` (documented in SQL comments in `supabase/migrations/20261026000000_learning_center.sql` and verified in `supabase/tests/learning_center.sql`)
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement

In Migration V1 (`20261025000000_core_v1.sql`), `public.vocabs` stored flat word strings per user with `UNIQUE (user_id, normalized_word)`. This prevented:

1. Grouping inflected surface forms (e.g., `"running"`, `"ran"`, or Japanese `"食べました"`) under a shared canonical lemma (`"run"`, `"食べる"`) when highlighting words on web pages.
2. Saving the same source word for multiple target languages (e.g., learning English `"probe"` in both Vietnamese `'vi'` and Japanese `'ja'`).

## 3. Decision

Upgrade the schema in V2 (`20261026000000_learning_center.sql`) to an **OntoLex-Lemon inspired lexical model**:

1. Shared read-only tables (`languages`, `lexical_sources`, `lexemes`, `forms`, `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, `example_translations`) store language-level lexical identity (`UNIQUE (language_code, lemma_key, part_of_speech)` on `lexemes`, plus `canonical` and `other` rows in `forms`).
2. User vocabulary (`public.vocabs`) references `lexeme_id` and `target_language_code` with `UNIQUE (user_id, lexeme_id, target_language_code)`.
3. Lexical entries are created exclusively through the `public.ensure_lexemes(jsonb)` security-definer RPC (and the `vocab_lexeme` trigger).

## 4. Rationale

- **Observed Evidence**: `supabase/migrations/20261026000000_learning_center.sql:14` (_"-- Shared OntoLex-Lemon dictionary model. Locale tags use BCP 47; language codes use ISO 639."_) and `supabase/tests/learning_center.sql:25-39`.
- **Uncertain / Unknown Rationale**: Why the sense/gloss/pronunciation tables (`senses`, `sense_glosses`, `pronunciations`) were created in V2 but not yet wired to cache Free Dictionary API responses in `apps/web/src/features/dictionary/server.ts` is not explicitly recorded (likely prepared for future server-side dictionary caching).

## 5. Consequences

- **Positive**: `GET /api/words?view=terms` returns both saved surface words and all associated `public.forms` for the user's saved `lexeme_id`s (`apps/web/src/features/vocabulary/server.ts:52`), enabling inflection-aware highlighting. Users can also save the same word across different target languages without conflict.
- **Trade-offs**: Saving a batch of words requires calling `ensure_lexemes` (chunked at 250 items) before calling `upsert_user_vocabs`.

## 6. Verification & Implementation References

- **Source Files**: `supabase/migrations/20261026000000_learning_center.sql`, `apps/web/src/features/vocabulary/server.ts`
- **Automated Tests**: `supabase/tests/learning_center.sql`, `apps/ext/tests/vocabulary-api.test.ts`
