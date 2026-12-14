# assignment

Ranks OCHWORLD property assistants for one inspection and says why (proposal §8.4).

**Inputs:** one `AssistantOption` per active assistant, from the database function
`inspection_assistant_options(booking)` (team only): whether they are free (the
database's own check, travel gaps included), how well they fit the area, the drive
from their previous job that day (or their base), the wait it creates, and how many
other jobs they have that day.

**Output:** the same list, free assistants first, cheapest first, with reasons. The
cheapest free one is `recommended`.

**Rules** (`config.ts`):

```
cost = travel minutes × 1 + wait minutes × 0.3 + (jobs that day − team average) × 5
     + 0 if they cover the area, 15 if they have no fixed areas, 45 if they cover other areas
```

The database still decides: it picks automatically at booking time (area first, then
the least busy, then the nearest base) and re-checks everything when the team assigns
someone (`assign_inspection_resources`). This module only explains and suggests
(ADR-0004).
