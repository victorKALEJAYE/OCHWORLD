# algorithms/transport-allocation

**Purpose.** Help with transport for inspections (proposal §8.2, Phase 7): suggest a vehicle type for a group, and order the team's list of trips by what needs doing first. The owner chose to arrange drivers by hand, so this module doesn't pick drivers or vehicles. Prices, who may change a trip and every status rule live in the database (migration 22, ADR-0004).

**Inputs and outputs**
- `vehicleChoices(types, passengers)`: each active type with whether it fits, which one is recommended (the cheapest that fits, as the database picks when the customer doesn't choose) and a reason.
- `prioritiseTrips(trips, now)`: trips with an urgency (`overdue`, `urgent`, `soon`, `later`, `done`), the pickup time (start minus the lead time) and a reason, most pressing first.

**Rules**
- A refund due is always at the top.
- A trip not arranged within 24 hours of pickup is urgent; past pickup it is overdue.
- A trip on a booking that isn't confirmed yet can wait (it may never be paid).
- Within a group, the earliest pickup comes first.

**Later.** Recommending a driver and vehicle pair (proposal §8.4) when drivers become records in the system.
