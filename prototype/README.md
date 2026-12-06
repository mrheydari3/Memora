# Stage One prototype — quarantined reference

This directory is a frozen record of the Stage One interactive prototype. It is
**not** a production source and is not part of the root build:

- `tsconfig.json` excludes `prototype/`.
- The root `package.json`, Metro graph, tests and `dist/` export never import it.
- `prototype/memora-v4/node_modules/` and `prototype/memora-v4/dist/` are local,
  ignored build output and are not tracked.
- The production engines live in `services/engines/`. That directory is the
  behavioural source of truth; do not mirror changes into `memora-v4/src/lib/`.
- The hand-off documents in `prototype/docs/` describe the prototype, not the
  current production tree. Current architecture and design law are in `docs/`.

The prototype is kept only for its approved visual and interaction reference,
and its 720-word demonstration data. Running it (`cd prototype/memora-v4 &&
npm install && npm run dev`) exercises the frozen reference, not this app.
