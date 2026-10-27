# Hướng dẫn cho tác nhân — Lingora

## Quy trình

1. Trước khi sửa hành vi, đọc [trạng thái](docs/STATES.md) và [kiến trúc](docs/ARCHITECTURE.md). Đánh dấu việc liên quan `[-]` khi bắt đầu; chỉ đổi thành `[x]` sau khi kiểm chứng, còn việc chưa xong giữ `[ ]`.
2. Với hành vi hoặc hợp đồng mới, đọc hoặc viết đặc tả trong [`docs/specs/`](docs/specs/README.md) trước khi triển khai.
3. Sau khi triển khai và kiểm chứng một đặc tả, ghi kết quả vào [`docs/reports/`](docs/reports/README.md), rồi liên kết báo cáo từ `docs/STATES.md`.
4. Khi cần đối chiếu Trancy, đọc [`docs/trancy-rea/`](docs/trancy-rea/00-README.md) như tài liệu tham chiếu **chỉ đọc**. Phân biệt điều đã quan sát, thiết kế đề xuất và điều chưa xác minh; không coi bộ này là mô tả mã Lingora.
5. Cập nhật tài liệu liên quan và chạy phép kiểm tra nhỏ nhất đủ chứng minh thay đổi.

## Quy ước

Theo [bản đồ và quy ước tài liệu](docs/README.md); mỗi thông tin có một nơi cập nhật.

Khi thay đổi import hoặc package boundary, đọc [kiến trúc hiện tại](docs/ARCHITECTURE.md) và giữ test `apps/extension/tests/workspace-boundaries.test.cjs` qua. Các lệnh build, test và cấu hình triển khai nằm trong [`package.json`](package.json) và [`README.md`](README.md).

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **trancy-rea** (3457 symbols, 6922 relationships, 234 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? Bootstrap with `npx`, `bunx`, or `pnpm dlx` — e.g. `bunx gitnexus@latest analyze` (npm 11 npx crash; #1939).

## Always Do

- **MUST run impact before editing.** Use `impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`; report callers, processes, and risk. Never substitute grep for graph analysis.
- **MUST analyze graph changes before committing.** Use `detect_changes({scope: "all"})` (MCP) or `node .gitnexus/run.cjs detect-changes --scope all --repo .` (CLI fallback). `partial: true` or `truncated: true` is not a clean check — a zero means unseen, not unaffected; re-run it. For regression review: `detect_changes({scope: "compare", base_ref: "main"})` or `node .gitnexus/run.cjs detect-changes --scope compare --base-ref "main" --repo .`.
- MUST warn on HIGH/CRITICAL `risk` pre-edit; never use `riskSharedAxes` to waive a HIGH/CRITICAL `risk` warning. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- **MUST treat `risk: UNKNOWN` as unresolved, not as low.** An empty caller set is not evidence the symbol is unused — it can also mean the callers are not resolvable by the index (plain-object property access, dynamic dispatch, cross-language calls). `impact` pairs `UNKNOWN` with a `riskNote` saying so. Confirm with a text search before treating the symbol as safe to change or delete; do not proceed on the strength of a zero.
- **MUST use `query({search_query: "concept"})` for concepts/flows, `context({name: "symbolName"})` for a named symbol, or `impact` for blast radius, on read-only callers, dependencies, imports, or execution flow.** Graph first; text search only for empty/`UNKNOWN`/literals.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method before MCP/CLI impact analysis.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis, and never read `UNKNOWN` as an all-clear — it means the walk could not answer, which is the one verdict that requires confirming by other means.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit before MCP/CLI graph change analysis.

## Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/trancy-rea/context` | Codebase overview, check index freshness |
| `gitnexus://repo/trancy-rea/clusters` | All functional areas |
| `gitnexus://repo/trancy-rea/processes` | All execution flows |
| `gitnexus://repo/trancy-rea/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
