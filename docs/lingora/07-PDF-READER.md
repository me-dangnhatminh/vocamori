# 07 — PDF Translator & Reader

**Quan sát `[OBS]`:** công cụ PDF tham khảo: extract PDF → Markdown, OCR scanned pages, tables/formulas, bilingual side-by-side, AI screenshot Q&A, contextual read; Reader 1.0 (07/2026) supports books with word/sentence translation, side-by-side context, saved word highlighting. **Không coi accuracy quảng cáo >95% là SLA đã độc lập kiểm chứng.**

## 1. Scope & file support `[DESIGN]`

- **DOC-001** Upload PDF; preflight file type/MIME, page count, size, encryption, permissions, malware scanner, quota estimation.
- **DOC-002** Display original PDF pages with text layer when available; scanned pages → OCR only after consent.
- **DOC-003** Parse output `Document → Page → Block → Span`, preserve page number, headings, paragraphs, lists, equations, tables, images metadata.
- **DOC-004** Render extraction to sanitized Markdown plus location anchors; allow compare original PDF vs extracted text.
- **DOC-005** Translation chunked by structural block/sentence; queue asynchronously, show progress per page, allow partial reading.
- **DOC-006** Bilingual mode original+translated in aligned panes/paragraphs; scrolling in either pane highlights corresponding block.
- **DOC-007** `Alt+click`/select paragraph aligns/searches corresponding source block where supported `[OBS Alt shortcut product page]`.
- **DOC-008** AI screenshot Q&A: user selects crop → assistant uses extracted text/visual context, displays evidence page reference; no invented page cite.
- **DOC-009** Reader ingest permitted EPUB/TXT/Markdown (proposed; exact sản phẩm tham khảo import formats not verified), retain chapter index and bookmark.
- **DOC-010** Reader word/sentence selection triggers standard lookup/save/context and highlights learned vocabulary.

## 2. Processing pipeline `[DESIGN]`

1. `upload-init` signed upload URL with content type/size cap.
2. Upload bytes to private encrypted object storage; AV scan.
3. Parse PDF: digital text blocks first; OCR per page if no text layer / poor extraction.
4. Build layout blocks with `bbox`, reading order, page, columns, tables/formulas, source text.
5. Normalize to Markdown+structured AST; present extraction preview with correction option.
6. Language-detect per block; request translation by target language/provider. Cached content hash (user-isolated).
7. Align translated sentence to source using IDs; no floating-text remapping based on order alone.
8. Render source PDF, Markdown view, bilingual side-by-side; export only user-owned/permitted artifacts.

## 3. UI wire inventory

- Upload page: drag-drop, select file, limits, private-by-default notice.
- Recent docs/history: file name, pages, progress, language, created, delete.
- Extraction state: page count, current stage, cancel, partial success.
- Reader toolbar: original/translation toggle, view modes, search, notes, lookups, page navigator, AI Q&A.
- Contextual Q&A: user-selected crop + question + answers with block/page references, explicit 'AI response may be wrong'.

## 4. Data entities

`document(id, userId, title, mime, storageKey, fileHash, pageCount, lang, status, createdAt)`; `document_block(id, documentId, pageNo, order, bbox, type, sourceText, markdown, confidence)`; `block_translation(blockId, lang, engine, text, status)`; `document_annotation(id, blockId, userId, selection, note)`.

## 5. Limits and failures

- PDF password-protected: require owner-supplied password through secure ephemeral flow or give unsupported message; never attempt brute force.
- Upload too large/unsupported: reject before costly processing; page quota charged for **successfully processed pages** (recommended).
- OCR low confidence: mark block as uncertain, expose original crop for correction, never claim precision.
- Scientific math/code: preserve math tokens, avoid translation of variable names/LaTeX commands.
- Multi-column: detect reading order, user can correct if ambiguous.
- Broken/missing text: side-by-side keeps both pages but warns mismatch.
- Copyright/paywall/DRM: process only content user is entitled to upload; respect retention and deletion rights.

## 6. Acceptance

1. Text PDF → Markdown retains page numbering, headings/tables at practical fidelity.
2. Scanned 3-page PDF → OCR queue with per-page statuses and correction markers.
3. Tapping a bilingual block highlights corresponding original page span.
4. Cropped figure Q&A displays page evidence and handles no-text gracefully.
5. Delete document invalidates download access and schedules storage purge.
6. Reading book saves word with chapter/paragraph rather than arbitrary URL.

**Nguồn:** official PDF page, product changelog Reader 1.0, pricing; see `16`.
