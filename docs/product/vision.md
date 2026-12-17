---
id: DOC-PROD-001
title: VocaMori product vision and scope
description: Who VocaMori serves, how learners move from reading or watching to practice, and where the product stops.
type: product-vision
status: draft
owner: product
version: 2.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-PROD-002
  - DOC-PROD-003
---

# VocaMori product vision and scope

## Purpose

VocaMori helps people learn a language from what they read and watch. A learner can understand a phrase in the moment, save the example that made it meaningful and return to it for practice.

A translation answers an immediate question. Remembering the expression later takes another encounter with it. VocaMori keeps the original sentence, page or video moment with the material the learner chooses to study.

## Who uses VocaMori

- **Learners reading on the web** look up unfamiliar expressions without losing their place. They can recognize saved words on later pages and decide which new words are worth studying.
- **Learners watching YouTube** follow captions, compare translations, replay a difficult line and practice speaking or writing what they hear.
- **Learners returning to study** organize saved material by topic and review it when due. The same person can move between all three activities.

## Example learning journey

A learner hears “She took the train” in a video. Here is one way they can study the expression over time.

1. **Understand.** The learner pauses on “took”, checks its meaning in the sentence and recognizes the base form “take”.
2. **Save.** They save the word to a Travel Deck and keep the sentence with its video timestamp.
3. **Practice.** They replay the line, repeat it aloud or write it from memory. A later prompt can hide “took” in the original sentence.
4. **Review.** They rate how easily they recalled the word. VocaMori schedules the next review and shows their progress.
5. **Recognize.** When they encounter a saved form while reading, a highlight offers a way back to the entry.

## Access and continuity

| Learner                | Available experience                                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Using VocaMori locally | Try the Web demo or use the Chrome Extension for captions, lookup, saving and practice. Local material stays with that browser profile until the applicable import or sync rules take effect. |
| Signed in              | Use the Web Learning Center and Extension together. Synchronize vocabulary, Decks, sentences, reviews and supported preferences. Each account has its own library and progress.               |

Learners can keep working through a temporary loss of connectivity in the Extension. Pending changes belong to the learner who made them. The [import rules](requirements.md#vocabulary-and-decks) explain what happens to material saved before sign-in.

## Scope boundaries

- **Reading.** The Extension works with selectable text on permitted web pages. Browser-internal pages and the Chrome Web Store are outside its scope.
- **Video.** The Extension follows the main player on a YouTube watch page. Studio uses bundled lessons, transcripts learners supply or caption excerpts they choose to transfer. Opening a video link alone does not retrieve its captions. [Caption sourcing decision](../architecture/decisions/ADR-005-user-supplied-youtube-captions.md)
- **Speaking.** Shadowing feedback compares a transcript of the attempt with the caption. Acoustic pronunciation and intonation scoring are outside its scope.
- **Commercial scope.** The current learning experience has no paid plans or billing workflow.

See the [glossary](glossary.md) for terminology and the [requirements catalog](requirements.md) for measurable behavior, feature specifications and open decisions.
