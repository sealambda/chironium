# Scheduling

Adds booking behavior to Ash resources that your application owns, in PostgreSQL. It is licensed under [Apache 2.0](LICENSE), unlike the rest of this repository.

The library provides the standard fields, the rule against overlaps, the free time calculation, and the actions that book, repeat, move and cancel. Your application defines the tables, adds its own fields, permissions and API, and decides what happens after a booking.

## Usage

Define one resource per entity and add the matching module to each:

```elixir
defmodule MyApp.Appointment do
  use Ash.Resource, domain: MyApp.Calendar, data_layer: AshPostgres.DataLayer

  use Scheduling.Appointment,
    service: MyApp.Service,
    series: MyApp.Series,
    attendee: MyApp.Attendee,
    allocation: MyApp.Allocation,
    time_zone: &MyApp.Settings.time_zone/1,
    listener: MyApp.BookingEmails
end
```

- `Scheduling.Schedule` needs a boolean `bookable` calculation on your resource. It decides whether the schedule is offered, for example only while a staff member is employed.
- `Scheduling.Attendee` takes the name of your own relationship to a client, so clients are linked with a real foreign key.
- `time_zone` receives the tenant and returns an IANA time zone. Weekly hours and series are read in it.
- `listener` implements `Scheduling.Listener` and runs in the same transaction as the booking.
- `offered?` is optional. It receives a service and a staff member's schedule, and returns whether clients can book them together.
- For moves and cancellations with `scope: :later`, send `expected_series` with the `id` and `version` of each previewed appointment, including the selected one. A stale preview returns `:changed`.
- The optional `authorize_series` callback receives the locked appointments and the scheduling scope. Return `:ok` or `{:error, reason}` to allow or reject the whole edit.
- The repository must install the `btree_gist` extension.
