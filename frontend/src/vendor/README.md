# Vendored libraries

Copied from npm unmodified (marked's trailing `sourceMappingURL` comment is removed because
the map is not shipped). They are vendored rather than installed so the explainer renderer
matches the Trucking Stack Atlas (`core-stack/trucking/offboard/explainers/stack/vendor`)
byte for byte and needs no registry access to build. The `.d.ts` files declare only what
`src/explainers` uses.

| Library | Version | License | Files |
| --- | --- | --- | --- |
| marked | 14.1.3 | MIT | `marked.esm.js` |
| js-yaml | 4.1.0 | MIT | `js-yaml.js` (the package's `dist/js-yaml.mjs`) |
