import { addDays, parseISO } from "date-fns";

import type { FeedEvent } from "@/features/customers/types/activity-feed";
import type { FeedActor } from "@/features/customers/types/feed-actor";
import { actorFromVersions, uniqueActors } from "@/features/customers/types/feed-actor";
import type { SubscriptionRecord } from "@/shared/types/subscriptions";

import { calendarDateToIso } from "./activity-feed-dates";

const SUBSCRIPTION_ENDING_HORIZON_DAYS = 90;

type SubscriptionPause = NonNullable<SubscriptionRecord["pauses"]>[number];
type SubscriptionActor = FeedActor | undefined;

function latestClosedPause(pauses: readonly SubscriptionPause[]): SubscriptionPause | null {
  return pauses.reduce<SubscriptionPause | null>((latest, pause) => {
    if (!pause.endDate) {
      return latest;
    }
    if (!latest?.endDate || pause.endDate > latest.endDate) {
      return pause;
    }
    return latest;
  }, null);
}

function pauseEvents(
  subscription: SubscriptionRecord,
  actor: SubscriptionActor,
  timeZone: string | undefined,
): FeedEvent[] {
  const pauses = subscription.pauses ?? [];
  const latestClosed = latestClosedPause(pauses);
  const events: FeedEvent[] = [];

  for (const pause of pauses) {
    events.push({
      kind: "subscription",
      id: `${pause.id}-paused`,
      date: calendarDateToIso(pause.startDate, timeZone),
      actors: uniqueActors([actor]),
      variant: "paused",
      payload: subscription,
      pause,
    });

    if (!pause.endDate) {
      continue;
    }

    const isCancellation = subscription.state === "canceled" && pause.id === latestClosed?.id;
    events.push({
      kind: "subscription",
      id: `${pause.id}-${isCancellation ? "cancelled" : "resumed"}`,
      date: calendarDateToIso(pause.endDate, timeZone),
      actors: uniqueActors([actor]),
      variant: isCancellation ? "cancelled" : "resumed",
      payload: subscription,
      pause,
    });
  }

  return events;
}

function finishEvent(
  subscription: SubscriptionRecord,
  actor: SubscriptionActor,
  horizon: Date,
  timeZone: string | undefined,
): FeedEvent | null {
  if (subscription.state !== "active" || !subscription.effectiveEndDate) {
    return null;
  }

  const endIso = calendarDateToIso(subscription.effectiveEndDate, timeZone);
  if (parseISO(endIso) > horizon) {
    return null;
  }

  return {
    kind: "subscription",
    id: `${subscription.id}-finished`,
    date: endIso,
    actors: uniqueActors([actor]),
    variant: "finished",
    payload: subscription,
  };
}

export function normalizeSubscriptions(
  subscriptions: SubscriptionRecord[],
  personName: string | null | undefined,
  timeZone?: string,
): FeedEvent[] {
  const horizon = addDays(new Date(), SUBSCRIPTION_ENDING_HORIZON_DAYS);
  const events: FeedEvent[] = [];

  for (const subscription of subscriptions) {
    const recorder = actorFromVersions(subscription.paperTrailVersions, personName);
    // The subject of a subscription event is the patient: render the patient
    // as the actor and the practitioner who recorded it as the note author.
    const trimmedPerson = personName?.trim();
    let actor: SubscriptionActor;
    if (trimmedPerson) {
      const noteAuthor = recorder && recorder.name !== trimmedPerson ? recorder.name : undefined;
      actor = { name: trimmedPerson, noteAuthorName: noteAuthor };
    } else if (recorder) {
      actor = { name: recorder.name, id: recorder.id };
    } else {
      actor = undefined;
    }

    if (subscription.startDate) {
      events.push({
        kind: "subscription",
        id: `${subscription.id}-started`,
        date: calendarDateToIso(subscription.startDate, timeZone),
        actors: uniqueActors([actor]),
        variant: "started",
        payload: subscription,
      });
    }

    events.push(...pauseEvents(subscription, actor, timeZone));

    const finished = finishEvent(subscription, actor, horizon, timeZone);
    if (finished) {
      events.push(finished);
    }
  }

  return events;
}
