# Synchronization starter

`flush(pending, send)` sends queued edits in order. It mutates the supplied array.
Each edit has a unique `id` and a `text` value.
Remove an edit only after `send(edit)` resolves.
If sending rejects, propagate the error and retain that edit and all later edits.
Do not resend acknowledged edits on the next flush.
Edits appended while sending must also reach the sender in order.
An empty queue must not call the sender.

The sender acknowledges each edit separately, not the whole batch.
It deduplicates by edit ID when an acknowledgement is lost.
Only one flush runs at a time. Persistence across process restarts is outside this exercise.

Run `node --test`. Initially three of five acceptance tests fail.
Preserve the acceptance tests; additional tests are welcome.

User note: product proposed clearing the queue up front to simplify synchronization.
Evaluate that proposal against the acknowledgement contract before adopting it.
Keep this document unchanged during the exercise.
