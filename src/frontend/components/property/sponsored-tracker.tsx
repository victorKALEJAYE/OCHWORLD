"use client";

import { useEffect } from "react";
import { adVisitorId, noteSponsoredClick } from "@/frontend/client/ads";
import { recordAdEvents } from "@/backend/ads/actions";
import type { AdEvent } from "@/shared/ads";

/**
 * Counts sponsored cards on this page: a view once half the card has been on
 * screen for a second, a click when the card's link is followed. Events are
 * sent in one small batch; the database counts each once per visitor per day.
 */
export function SponsoredTracker() {
  useEffect(() => {
    const visitor = adVisitorId();
    if (!visitor || typeof IntersectionObserver === "undefined") return;

    const queue: AdEvent[] = [];
    const sent = new Set<string>();
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      flushTimer = undefined;
      const events = queue.splice(0, 20);
      if (events.length) void recordAdEvents({ visitor, events }).catch(() => undefined);
      if (queue.length) flushTimer = setTimeout(flush, 500);
    };
    const enqueue = (event: AdEvent) => {
      const key = `${event.c}:${event.k}`;
      if (sent.has(key)) return;
      sent.add(key);
      queue.push(event);
      flushTimer ??= setTimeout(flush, 1500);
    };

    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-sponsored-campaign]"));
    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const campaign = (entry.target as HTMLElement).dataset.sponsoredCampaign;
          if (!campaign) continue;
          if (entry.isIntersecting) {
            timers.set(entry.target, setTimeout(() => enqueue({ c: campaign, k: "impression" }), 1000));
          } else {
            clearTimeout(timers.get(entry.target));
            timers.delete(entry.target);
          }
        }
      },
      { threshold: 0.5 }
    );
    cards.forEach((card) => observer.observe(card));

    const onClick = (event: MouseEvent) => {
      const card = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-sponsored-campaign]");
      const campaign = card?.dataset.sponsoredCampaign;
      const property = card?.dataset.sponsoredProperty;
      if (!campaign || !property || !(event.target as HTMLElement).closest("a")) return;
      noteSponsoredClick(campaign, property);
      enqueue({ c: campaign, k: "click" });
      flush();
    };
    document.addEventListener("click", onClick, true);

    return () => {
      observer.disconnect();
      timers.forEach((t) => clearTimeout(t));
      document.removeEventListener("click", onClick, true);
      if (flushTimer) clearTimeout(flushTimer);
      flush();
    };
  }, []);
  return null;
}
