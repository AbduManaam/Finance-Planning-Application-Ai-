# domain/

Plan logic used by more than one feature, and the types that go with it, for example "today's safe-to-spend" for both home and plan. Calls the engine through `core/engine`; never does arithmetic on money (CLAUDE.md, ADR-0007). Imports only `core/`.
