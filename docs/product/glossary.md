---
id: DOC-PROD-002
title: VocaMori product glossary
description: Shared meanings for vocabulary, practice, captions, learner accounts and synchronization.
type: glossary
status: draft
owner: product
version: 2.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-PROD-001
  - DOC-PROD-003
  - DOC-ARCH-002
---

# VocaMori product glossary

Use these terms consistently in requirements, feature specifications and interface copy. The [requirements catalog](requirements.md) owns product limits and rules. The [data model](../architecture/data-model.md) and [contracts](../contracts/README.md) describe how the same concepts are represented and exchanged.

## Learners and languages

- **Local learner.** A person using VocaMori in a browser profile without signing in.
- **Signed-in learner.** A person using a VocaMori account to access their library and progress across supported experiences.
- **Source language.** The language of the original word, sentence or caption.
- **Target language.** The language the learner wants to translate into. A second target language can appear in multilingual captions.
- **Interface language.** The language of menus and controls. A learner can read menus in Vietnamese while translating Japanese into English.
- **Translation engine.** A service the learner can select to produce a translation. Comparison shows results from multiple engines for the same passage.

## Words and collections

| Term           | Meaning                                                                                                          | Example                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Lexeme         | A vocabulary unit identified by its language, base form and part of speech.                                      | The noun “book” and the verb “book” are separate English lexemes.                          |
| Lemma          | The base form used to name a lexeme.                                                                             | “Take” is the lemma of the verb in “She took the train”.                                   |
| Lexical form   | A way a lexeme appears in text. The canonical form is its lemma.                                                 | “Take”, “takes” and “took” are forms of the same verb.                                     |
| Surface form   | The actual spelling encountered or saved in a particular example.                                                | The learner selects “took” in the video.                                                   |
| Saved word     | A learner's entry for a lexeme and target language, with its meaning, context, Deck and review progress.         | Saving “take” for Vietnamese and Japanese creates two entries.                             |
| Word identity  | What makes two saves refer to the same entry for a learner.                                                      | Changing the saved form from “takes” to “took” preserves the entry and its review history. |
| Known word     | A word the learner marks as familiar. This choice is independent of a scheduled review grade.                    | A familiar word can be excluded from discovery suggestions.                                |
| Suggested word | A possible new word that VocaMori highlights for the learner to consider.                                        | A reader can look up a suggestion before saving it.                                        |
| Deck           | A named collection of a learner's saved words.                                                                   | Travel, Work or Food                                                                       |
| Default Deck   | The permanent collection called “My words”.                                                                      | It receives words when a custom Deck is deleted.                                           |
| Active Deck    | The Deck currently selected for an action such as saving or practice.                                            | Choosing Travel directs the next save there.                                               |
| Saved sentence | A passage kept as a study item in its own right, with its source, available translation and optional video time. | A learner can practice the whole line “She took the train” in Dictation.                   |

## Practice and review

- **Spaced repetition system (SRS).** Scheduling another encounter with an item based on previous attempts and the learner's rating.
- **Review.** A graded study attempt. The **review grade** is the learner's rating of recall difficulty. The choices are Again, Hard, Good and Easy.
- **Review stage.** A word's current position in its learning schedule. New words await their first review. Learning words need another attempt soon. Review words return at scheduled intervals. Mastered words have reached a longer interval and can still become due.
- **Due word.** A previously reviewed word whose next review time has arrived. New words are counted separately.
- **Recall queue.** The ordered set of eligible words selected for a study session. A snapshot keeps the session stable as individual grades change the next due dates.
- **Flashcard.** A prompt with an answer the learner can reveal. **Reverse Recall** prompts with the meaning and asks for the original word.
- **Active Recall (Cloze).** Reconstructing a hidden word from its original sentence. For example, “She ___ the train”.
- **Quick Quiz.** Choosing a word's meaning from a set of alternatives.
- **Dictation.** Listening and typing what was heard. Feedback compares the attempt with the expected text and can offer the next word as a hint.
- **Shadowing.** Repeating a spoken line. Feedback compares the recognized or entered words with the caption and identifies matches, close attempts, omissions and additions.

## Video and captions

- **Subtitle cue.** One caption segment with a start time, end time and source text. A cue can have translations.
- **Transcript or track.** An ordered sequence of cues for a video. A learner can adjust their timing in Studio.
- **Subtitle display mode.** Original shows source text, Target shows a translation, Bilingual shows both, Multilingual adds a second translation, and Blur conceals the translation until revealed.
- **Caption transfer.** Sending the cues observed in a viewing session to Studio. The resulting excerpt may cover only part of the video.

## Saving and synchronization

- **Pending change.** A local action awaiting confirmation from the learner's account.
- **Rejected sync item.** A change that needs attention before it can be accepted. Other valid changes can still synchronize.
- **Retry identity.** The reference that ties repeated delivery attempts to one action. Retrying a review after an interrupted connection should count it once.
- **Continuation point.** The place where the next page of results begins, even when several items were saved at the same time.

See the [vocabulary specification](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) for retry identifiers and pagination cursors.
