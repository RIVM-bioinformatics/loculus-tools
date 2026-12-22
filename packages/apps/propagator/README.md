# Loculus Propagator

The propagator submits FASTA and metadata from one Loculus collection to a
target organism collection. It authenticates through the shared Loculus service
and shows a preview before submitting.

The URL parameters are `auth-client-id`, `auth-endpoint`, `auth-realm`,
`return-url`, `target-organism`, `input-fasta`, and `input-metadata`.
`return-url` is the backend base URL. The target organism is appended as
`/{target-organism}/submit`.

Before submission, the app removes the `accession` and `accessionVersion`
metadata columns, ensures sequence headers match a unique metadata `id`, and
uses the metadata `groupId`. The backend receives `dataUseTermsType=OPEN`.

Run the demo with:

```bash
pnpm --filter @rivm-loculus-tools/propagator-demo start
```

The demo opens with local sample data and mocks the submission endpoint. The
repository's `pnpm start` command starts it alongside the other authenticated
demos.
