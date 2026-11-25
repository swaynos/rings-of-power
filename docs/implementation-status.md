# Implementation status

This is a development build, not an accepted release.
The current workflow supports direct work with one optional worker.

## Current scope

The [operator guide](operator-guide.md) defines the current workflow and limits.
The project targets OpenCode versions later than the `2.*` series.
Rings uses native sessions, messages, usage, and worker metadata.
It has no separate database, reservation protocol, or automatic restart recovery.

The [design intent](../README.md#design-intent-for-agents) defines the Three,
Seven, Nine, abstract Wizard tie-breakers, conflict resolution, and their work
hierarchy as the direction for development.
These roles, lifetimes, model policies, dispute rules, and `/goal` integration
are not yet implemented.

## Future assessment

Reassess implementation, usability, performance, and cost after the new design
is introduced. Earlier measurements and conclusions do not establish results for
that design.
