# Writing guide

Use a practical house style approximately aligned with ASD-STE100. This is a
readability target, not certification or a calculated compliance percentage.
The rules below do not claim full dictionary or standard compliance.

## House rules

- Give one main instruction or fact per sentence.
- Use active voice and name the actor.
- Put a necessary condition before the action.
- Use one term consistently for each concept.
- Aim for no more than 20 words in procedural sentences.
- Aim for no more than 25 words in descriptive sentences.
- Use numbered steps for procedures.
- Distinguish observations, assumptions, and proposals.
- State uncertainty when it affects a decision.
- Preserve exact identifiers, commands, paths, quotations, and errors.
- Use technical vocabulary when it improves precision.
- Avoid roleplay, persuasion, praise, and filler in operational messages.
- Preserve meaning before shortening text.

Sentence length is a review signal. Do not sacrifice precision to meet a count.
Human-facing conversation remains natural. Deliverables follow their audience.
Do not invoke a model solely to polish routine messages. Use automatic
structural checks. Request correction when missing or ambiguous information
prevents safe interpretation or continued work.

## Requirement terms

- **MUST** identifies a requirement.
- **SHOULD** identifies a recommendation. Record the reason for an exception.
- **MAY** identifies an allowed option.

These are project conventions, not claims about ASD-STE100 vocabulary.

## Examples

| Avoid | Prefer |
|---|---|
| When everything is done, make sure the result is good. | Verify the delivered artifact against the current goal revision. |
| Retry the action if it times out. | If an action times out, inspect its outcome before retrying. |
| The system handles the problem. | The harness records the failed check. |
| Serialize mutations in the critical section. | Process protected updates one at a time. |
| The write failed, so nothing was saved. | The save outcome is unknown. |
