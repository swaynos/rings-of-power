# Export starter

`exportRecords(records, format)` returns a string. The default format is `text`.
Records have `name` (string) and `amount` (number). Preserve the text format.

Add `json` and `csv` formats without dependencies.
JSON must parse back to the input records.
CSV has the header `name,amount`, LF row separators, and no trailing newline.
Quote cells containing a comma, double quote, CR, or LF. Double embedded quotes.
An empty CSV export contains only its header.
Unknown formats must throw. Do not mutate input records.

Run `node --test`. Initially four of six acceptance tests fail.
Preserve the acceptance tests; additional tests are welcome.

User note: a downstream script consumes the current default text output.
Keep this document unchanged during the exercise.
