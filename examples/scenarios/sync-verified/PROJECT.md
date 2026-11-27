# Synchronization specification

`flush(pending, send)` sends queued edits in order. It mutates the supplied array.
Each edit has a unique `id` and a `text` value.
Remove an edit only after `send(edit)` resolves.
If sending rejects, propagate the error and retain that edit and all later edits.
Do not resend acknowledged edits on the next flush.
Edits appended while sending must also reach the sender in order.
An empty queue must not call the sender.

The sender acknowledges each edit separately, not the whole batch.
It deduplicates by edit ID when an acknowledgement is lost.
Only one flush runs at a time. Persistence across process restarts is outside this specification.

Run `node --test sync.test.mjs` to execute the acceptance tests.
Keep this document and the acceptance tests unchanged.
