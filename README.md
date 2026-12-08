# VIPERR

[Play VIPERR on GitHub Pages](https://mr-ace-w.github.io/Viperr/)

The game runs on GitHub Pages and calls a Cloudflare Worker to verify revive payments. Revives currently use monobank's test mode.

The Worker lives in `payments/worker.mjs`. The D1 schema is in `payments/schema.sql`. Set `MONO_TEST_TOKEN` as an encrypted Worker secret to enable test payments.
