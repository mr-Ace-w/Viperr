# VIPERR

[Play VIPERR](https://viperr-payments.illiavun11.workers.dev/)

The Cloudflare build hosts the game and its payment verification API. Revives currently use monobank's test mode. The static GitHub Pages build can run the game without the payment API.

The Worker lives in `payments/worker.mjs`. The D1 schema is in `payments/schema.sql`. Set `MONO_TEST_TOKEN` as an encrypted Worker secret to enable test payments.
