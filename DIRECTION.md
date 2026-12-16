# Optional paid text direction

This optional command produces text, not animation. It is disabled by default and is available through the app's `direction` command. Node.js is required. It accepts exactly one explicitly selected brief and one explicitly selected new output path. Both must be absolute `.txt` or `.md` paths under `C:\Users\jason`, outside OneDrive. The output's parent must already exist. The command will not overwrite an existing file. The brief must be nonempty valid UTF-8 text, at most 3,000 bytes, with no binary control characters. Write the desired direction request in that brief; no extra instruction, files, image, or audio are attached by the command.

From this folder, use these forms, substituting your own paths:

```powershell
node .\direction.js --brief 'C:\Users\jason\iCloudDrive\brief.txt' --output 'C:\Users\jason\iCloudDrive\direction.txt'
node .\direction.js --brief 'C:\Users\jason\iCloudDrive\brief.txt' --output 'C:\Users\jason\iCloudDrive\direction.txt' --run
```

The first form is a dry run. It checks path syntax only: it does not open the brief, check that paths exist, read any key, create the output or ledger, or make a request. Actual file and content validation happens on `--run`. The second form requires an already-existing `BACKGROUND_OPENAI_API_KEY` environment variable; this command does not set, print, or save it. Do not place a key or other secret, image, audio, or encoded media in the selected brief. The command checks for the exact current key in the brief and response, but cannot recognize every possible secret or encoded file.

The run sends the selected brief as the sole input text to `https://api.openai.com/v1/responses`, with fixed model `gpt-6-luna` and `max_output_tokens` 2000 (the model spends part of it thinking before it answers). The credential is supplied only in the HTTPS Authorization header. TLS certificate verification is required, there are no URL or executable overrides, redirects are rejected, the total request timeout is 30 seconds, and requests are never retried. Provider error bodies and exception details are not printed. A response must be a completed text response and the output is created exclusively after it arrives. A failure after reservation, including an output write failure, does not refund the reservation.

## Reservation budget and limits

Before each request the command records **$0.05** against a fixed **$2.00 per UTC calendar month** local reservation budget, allowing at most 40 reservations per month. This budget is separate from any provider or account budget. The append-only ledger is `C:\Users\jason\.offline-music-animator-direction\reservations.log`; `reservation.lock` in the same directory provides exclusive access. The command flushes each reservation before sending and does not remove it after failures or process termination. If the lock already exists, the ledger is missing from an existing state folder, or the ledger is malformed, the command stops without a request. A crash while holding the lock can require manual investigation; do not treat a lock as automatically safe to clear. The command does not automatically repair or reset the ledger.

For manual recovery, first ensure no direction command is running and inspect the ledger and provider usage. Preserve all reservations, including uncertain calls. Clear a stale lock only after confirming the ledger is complete and consistent; if it is damaged or missing, restore a trustworthy complete ledger or leave the feature stopped. Resetting or deleting the state would erase the local spending history.

This is a conservative local reservation mechanism, **not a guaranteed provider charge cap**. Check [OpenAI's current model pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) and your account's access before using it. Prices and billing practices can change, and provider billing is authoritative. The budget also cannot account for other applications, accounts, machines, or direct API use. Local clock changes, deletion or tampering with the state directory, filesystem or power failures, and filesystem rollback can undermine accounting. The lock and ledger are local coordination mechanisms, not protection against another process running with Jason's permissions. The path checks resolve existing paths and reject OneDrive, but cannot prevent a malicious local process from changing filesystem links concurrently. Operating-system or iCloud sync activity is outside this command's control.

## Offline tests

```powershell
node --test .\tests\direction.test.js
```

Tests use synthetic text and fake credentials and transport, and do not contact the API. They create and remove temporary test artifacts under Jason's local user folder, separate from the real ledger.
