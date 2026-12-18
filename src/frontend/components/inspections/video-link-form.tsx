"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { Input } from "@/frontend/components/ui/input";
import { setInspectionVideoLink } from "@/backend/inspections/actions";

/**
 * Staff only (the team or the booking's assistant; the database checks):
 * paste the Google Meet, Zoom or WhatsApp call link for a virtual inspection.
 * Saving it emails the link to the customer (migration 35).
 */
export function VideoLinkForm({ bookingId, current }: { bookingId: string; current: string | null }) {
  const router = useRouter();
  const [link, setLink] = useState(current ?? "");
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, start] = useTransition();

  const save = (value: string) =>
    start(async () => {
      const res = await setInspectionVideoLink(bookingId, value);
      setMessage(
        res.ok
          ? { ok: true, text: value ? "Saved. The link has been emailed to the customer." : "Link removed." }
          : { ok: false, text: res.message }
      );
      if (res.ok) router.refresh();
    });

  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(link.trim());
      }}
    >
      <label htmlFor="video-link" className="text-sm font-semibold">
        Call link (staff)
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="video-link"
          type="url"
          inputMode="url"
          placeholder="https://meet.google.com/…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          disabled={pending}
        />
        <Button type="submit" disabled={pending || link.trim() === (current ?? "")}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {current ? "Update and email" : "Save and email"}
        </Button>
        {current && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => save("")}>
            Remove
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Google Meet, Zoom or WhatsApp call link. Without one, call the customer on WhatsApp video at the booked time.</p>
      {message && (
        <p role="status" className={message.ok ? "text-sm text-success" : "text-sm text-destructive"}>
          {message.text}
        </p>
      )}
    </form>
  );
}
