# Working on Closet Search

Read PRODUCT.md, ENGINEERING.md, TASKS.md and DECISIONS.md first. Use the existing product and task documents as the vision and roadmap. Record significant tradeoffs and outstanding launch work there.

## Priorities

Start with designer and archive discovery. A shopper must be able to search a brand, browse continuously, inspect a piece and compare the same model across sources. Show original money and sourced USD equivalents, explain size and condition differences, and separate asking prices from confirmed sales. Keep market research free during the beta. Visual discovery must protect user photos.

## Autonomy

Implement and test scoped work independently. Continue independent tasks when blocked. Never spend money, consume purchased credits, reveal secrets, or change the core vision. Do not assume time-limited release authority transfers to future sessions. Keep real data separate from test fixtures. Leave provider access disabled until the operator supplies the required authorization and credentials. No live emails, account creation with third parties, or billing activation as part of a test.

## Checks

- Use the locked pnpm workspace. Build shared packages before consuming their exports.
- Run focused tests during development. Check formatting, lint, typecheck, build and unit tests before handoff. Exercise browser flows on desktop and mobile, plus integration tests for persistence changes.
- Keep edits reviewable. Preserve unrelated work. Never hide test failures or relax safeguards to pass CI.
- Report what actually ran, what was simulated, and what remains blocked. A successful fixture run is evidence about code only.
