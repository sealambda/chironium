# Scheduling Module — Plan

Version 1 is built. The [AshBookings library](../lib/ash_bookings/README.md) provides the booking rules. Chironium's domain lives in `lib/chironium/scheduling` and its UI in `assets/src/features/scheduling`.

A scheduling module that lets an organization run its appointments in Chironium: set working hours, book, move and cancel, without ever double-booking a person or a room.

## Version 1

1. **Services:** name, length, places, setup and cleanup time, and which staff, rooms or equipment can provide them.
2. **Availability:** weekly hours, time off and closures.
3. **Free times:** offered only when everything the service needs is free. By default, times start every 15 minutes, up to 60 days ahead. Each service can change both.
4. **Staff calendar:** book, move, cancel, and mark each client arrived or no-show.
5. **Group sessions:** staff schedule a session with several places, such as a class for 12, and clients book a place until it is full.
6. **Recurring appointments:** staff repeat an appointment or group session every week or every few weeks, a set number of times. Example: "every Tuesday at 18:00, 10 times".
7. **Online booking page:** clients book without signing in, and cancel from a private link in their email. The link opens a page with a confirm button, because email scanners open links automatically.
8. **Rules per service:** minimum notice, cancellation deadline, and "staff can book only".
9. **Emails:** confirmation, change, cancellation and reminder. Booking a series sends one confirmation listing all its dates. They leave out sensitive details, such as the service name.
10. **Online services:** instead of in person, a service can take place by video call. Each practitioner has their own link per service, and clients join with a button in their emails.

## Entities

- **Service:** what can be booked, with its length, places and rules. Examples: "Nutrition consultation, 45 min + 10 min cleanup, 1 place" and "Yoga class, 60 min, 12 places".
- **Schedule:** the calendar of one staff member, room or piece of equipment.
- **ServiceSchedule:** which schedules can provide which service. A booking takes one of each linked kind.
- **WorkingHours:** a schedule's weekly hours. Example: "Mondays 9:00–13:00".
- **Closure:** a period off, for one schedule or the whole organization.
- **Appointment:** service, start, end, places and status (booked, fulfilled or cancelled). A group session is one appointment with several places.
- **Series:** links the appointments created together by a repeat. Each one is a normal appointment that can be moved or cancelled on its own.
- **Attendee:** one client's place in an appointment, with its own status (booked, arrived, cancelled or no-show). An individual appointment has one attendee.
- **Allocation:** the time an appointment takes from each schedule, including setup and cleanup. A database constraint rejects overlaps, even when two people book at the same moment. Cancelling frees the time.

The calendar requests free times for all visible schedules in one weekly query. Booking checks availability again under lock.

A group session takes the instructor and the room once, however many clients attend, so the overlap rule is the same for individual and group appointments. Booking a place locks the appointment while counting attendees, so a session can't be overfilled.

Before a series is booked, staff see which dates are not free and skip them or pick another time. The series is then booked all at once or not at all. Moving or cancelling applies to one appointment, or to it and all later ones.

Weekly hours and series use the organization's local time, so 18:00 stays 18:00 all year. When the clocks change, a time that is skipped is not offered, and a time that occurs twice is offered once, at its first occurrence. The calendar shows both occurrences with their UTC offsets so an appointment spanning the clock change stays visible.

## Booking Rules

- **Back to back:** an appointment ending at 11:00 doesn't conflict with one starting at 11:00. Times are stored in UTC.
- **Overlaps:** the database constraint ignores cancelled appointments. It needs the PostgreSQL extension `btree_gist`.
- **All or nothing:** booking, moving and cancelling each happen in one transaction. If a move fails, the original appointment stays as it was.
- **Repeated requests:** sending the same booking twice, for example with a double click, creates one appointment. A client can take only one place in a session.
- **Simultaneous edits:** if two staff members change the same appointment, the second sees a warning instead of overwriting the first change. For a series edit, the server locks the affected appointments and checks their IDs, versions and permissions against the preview before changing any of them.
- **Clear errors:** a conflict returns its own error, such as "This time was just taken.", never a generic failure.
- **Reminders:** moving an appointment reschedules its reminder, and cancelling stops it.
- **Settings changes:** changing a service or working hours never changes existing appointments.

## FHIR

The tables are our own, designed to be translated to FHIR R4 later.

- **Direct match:** Service → `HealthcareService`, Appointment → `Appointment`, Allocation and Attendee → `Appointment.participant`.
- **Close match:** Schedule → `Schedule` with a `Practitioner`, `Location` or `Device`. Calculated free times → `Slot`.
- **Partial match:** WorkingHours, Closure and ServiceSchedule. FHIR covers these for staff, only loosely for rooms, and not for equipment.
- **Not in FHIR R4:** series, number of places, arrival per person in a group, setup and cleanup time, minimum notice, cancellation deadline and "staff can book only".

## Isolation

`AshBookings` works outside healthcare, too. Booking a haircut with a barber and a chair works like booking a consultation with a practitioner and a room.

The library adds booking behavior to resources the application owns, the way `ash_state_machine` adds states to a resource.

- **The library provides** the standard fields, the overlap rule, the free time calculation, and the book, repeat, move and cancel actions.
- **Chironium defines** the tables on its own base resources, with its organizations, permissions, history and GraphQL API. It links Schedule to `Practitioner` and Attendee to `Patient` with real foreign keys.
- The library uses neutral words (staff, client, service), never "patient" or "practitioner", and never reads names or health data.
- Chironium depends on the library, never the reverse. A test enforces this.
- The library announces that an appointment was booked, moved or cancelled. Chironium looks up the names and sends the emails.
- It lives in its own folder under the Apache 2.0 license, while the rest of Chironium stays under the AGPL. It can become a separate package once a second application needs it.

Chironium hides an archived practitioner from booking and flags their future appointments.

**Trade-off:** a library that extends another application's tables takes more work up front than a module with its own. Version 1 supports only PostgreSQL and what Chironium needs.

## Who Sees What

- Practitioners see only patients whose care team they belong to. Booking an appointment adds the booked practitioner to the patient's care team, for new and existing patients. Without this, they couldn't open a patient who booked online.
- Staff see when everyone is busy, but client names only for patients they can already see. Other appointments show as "Busy".
- The booking page shows free times and places left, never who booked.

## On or Off per Organization

- Scheduling is off by default, so existing organizations see no change.
- Whoever operates the instance switches it on for an organization with a server command. Organization owners can see the setting but not change it.
- When it is off, the server refuses scheduling requests, the app hides its screens, the booking page shows "not found", and no scheduling emails are sent.
- Switching it off keeps the data.

## Screens

**Schedule page**, a new menu item:

```text
Tue 12 Jan   < Today >   [Day | Week]   [Practitioners | Rooms]   [+ Book]

        Dr. Meier            Dr. Rossi             Lena Vogt
09:00   Check-up · Anna K.   (free)                Nutrition · Tom B.
10:00   (free)               Follow-up · Eva S.    (cleanup)
```

- Click a free time to book. Choose the patient and service, and a free room is picked automatically. Choose "Repeat" to book a series.
- Click an appointment to move it, cancel it or mark it arrived.
- A group session shows its places, such as "Yoga 8/12". Click it to see, add or mark attendees.
- On a phone, the page becomes one practitioner's day as a list.

**Settings → Scheduling:** services, rooms and equipment, weekly hours, and closures.

**Patient page:** a card with upcoming and past appointments.

**Public booking page:** service → practitioner → time → contact details → confirmed. "Anyone available" is the default practitioner. Group sessions show the places left. If a time is taken meanwhile, the page keeps the details and offers the nearest free times.

The form asks for name, email and, optionally, phone number. If the name and email both match an existing patient, the appointment goes to that patient. Otherwise, Chironium creates the patient. The name must match too, because families often share an email address. The page responds the same way in both cases, so it never reveals who is a patient, and the form never changes an existing patient's details.

The page extends the existing rate limiter, to slow down bots and email flooding.

The screens reuse the existing components and add no calendar library. Demo organizations get sample appointments.

## Decisions

Product decisions:

- **Reminder:** one email, 24 hours before. An appointment booked later than that only gets the confirmation.
- **Permissions:** owners and admins do everything. Other practitioners book, move, cancel and mark arrivals on their own schedule only, and see colleagues as "Busy". Only owners and admins change services, rooms, hours and closures.
- **Limits for staff:** staff skip the minimum notice, the cancellation deadline and the booking horizon. They stay inside working hours and outside closures. Nobody can double-book.
- **Defaults:** a new service needs 2 hours of notice and can be cancelled until 24 hours before. "Anyone available" picks the free practitioner with the fewest appointments that day. A whole series is with one practitioner: whoever is free on most of its dates, and among those the one with the fewest appointments on them. An appointment is fulfilled once a client is marked arrived. The booking page and its emails use the organization's language.

Smaller choices:

- A room or piece of equipment without weekly hours is always open. A practitioner without hours is never bookable.
- Setup and cleanup must also fit inside the working hours.
- Moving "this and all later ones" shifts the later ones by the same number of local days and hours, or changes nothing if one doesn't fit.
- A practitioner can't change "this and all later ones" when a colleague has one of the later ones.
- Moving an appointment clears a no-show, because the client is expected again.
- An appointment with a client marked as a no-show can't be cancelled until staff undo the mark, so the record isn't lost.
- A service needs a practitioner. With only a room, it is not offered.
- Clients can't join a session whose practitioner or room is gone, or that falls in a closure. Staff move or cancel it.
- A client who corrects their details after a connection error keeps the same appointment, under the new details. If it was cancelled meanwhile, the page says so and offers other times.
- A contact who books online with the same name and email becomes a patient, without a second record.
- Changing only the practitioner or room sends no email, because the emails only tell the time.
- An online service needs a video link for each of its practitioners, and no room. All clients of a practitioner use the same link, so the settings ask for a waiting room.
- The join button goes through Chironium, which opens the room of whoever has the appointment at that moment. An email sent earlier stays right when the practitioner or their link changes. It works until an hour after the end, and not after a cancellation.
- An appointment stays in person or online as it was booked, even if the service changes later. Only new bookings follow the service.
- Practitioners removed from an online service keep their link for the appointments they still have. If an online appointment's practitioner has no link, staff see a warning on it.
- A practitioner can lack a link for an online service, for example when it was saved while they were away. Clients then can't book them for it, and the settings show whose link is missing. Staff still can, and send a link themselves.
- A practitioner who left can get their old record back, in an invitation or once they are a member again. They can be booked again when they accept the invitation, or right away as a member.
- When a room is deleted and the service has no other, its appointments can move without one.
- Emails about an online booking go to the address typed in the form, while the patient still has it.
- The booking page's queries work only at the page's own address, which limits requests.
- A client who books a session again gets the place they already have. The answer never reveals who is a patient.
- Online clients match an existing patient only when both name and email match, ignoring case.
- A cancel link works until the cancellation deadline.
- Transferring a booking to another patient revokes the previous patient's cancellation and join links, even if the booking later returns to them.
- Online booking allows 10 attempts per minute per IP address and 10 per hour per email address.

## Build Order

1. The library and Chironium's tables for individual appointments: free times, booking, moving and cancelling. Also the switch per organization.
2. Settings and the Schedule page, with demo data. This is the first version to show.
3. Group sessions.
4. Recurring appointments.
5. The patient card and emails.
6. The public booking page.

The Attendee table exists from step 1, so group sessions need no data migration.

Tests cover many clients booking the same time or the last place at once, two staff members editing the same appointment, back-to-back appointments, daylight saving changes, and access to other practitioners' patients.

## What Comes Next

Not part of version 1, roughly in order:

- **Packs:** prepaid sessions, such as "10 consultations". Booking uses one, and cancelling in time gives it back.
- **Memberships:** sessions included in a subscription plan.
- **Online booking of a series:** in version 1, only staff can repeat an appointment.
- **Custom booking questions:** staff attach a questionnaire to a service, and clients fill it in when they book.
- **Signed-in booking:** patients with an account book, reschedule and see their history.
- **Holding a time** while the client completes the booking, needed for online payment.
- **Payments:** online payment, deposits, no-show fees and promo codes.
- **Waitlist:** offer a cancelled time to the next person.
- **More reminders:** SMS and WhatsApp.
- **Calendar sync:** Google and Outlook.
- **Multiple locations and video appointments.**
- **FHIR API** for schedules, slots and appointments.
