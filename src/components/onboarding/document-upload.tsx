"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { FormAlert, type AlertState } from "@/components/auth/form-alert";
import { Button } from "@/components/ui/button";
import { recordVerificationDocument } from "@/server/onboarding/actions";
import { DOCUMENT_RULES, type DocumentKind } from "@/shared/onboarding/types";
import { createClient } from "@/client/supabase";

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Uploads one verification document straight from the browser to the
 * PRIVATE bucket (path <organization>/<random>.<ext>; storage RLS lets only
 * owners and admins write there), then records it. Nothing is kept in the
 * browser afterwards.
 */
export function DocumentUpload({ organizationId, kind, label }: { organizationId: string; kind: DocumentKind; label: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<AlertState>(null);

  async function upload(file: File) {
    setAlert(null);
    const ext = EXT[file.type];
    if (!ext) return setAlert({ type: "error", message: "Use a PDF, JPG, PNG or WebP file." });
    if (file.size > DOCUMENT_RULES.maxBytes) return setAlert({ type: "error", message: "That file is over 10 MB. Try a smaller photo or PDF." });

    setBusy(true);
    try {
      const path = `${organizationId}/${crypto.randomUUID()}.${ext}`;
      const supabase = createClient();
      const { error } = await supabase.storage
        .from("verification-documents")
        .upload(path, file, { contentType: file.type, upsert: false, cacheControl: "0" });
      if (error) {
        console.error("document upload failed", error);
        setAlert({ type: "error", message: "The file couldn't be uploaded. Check your connection and try again." });
        return;
      }
      const result = await recordVerificationDocument({
        organizationId,
        kind,
        storagePath: path,
        fileName: file.name.slice(0, 200),
        mimeType: file.type,
        sizeBytes: file.size,
      });
      if (!result.ok) {
        setAlert({ type: "error", message: result.message });
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={DOCUMENT_RULES.accept}
        className="sr-only"
        id={`upload-${kind}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <FileUp />}
        {busy ? "Uploading…" : `Upload ${label.toLowerCase()}`}
      </Button>
      {alert && <FormAlert state={alert} />}
    </div>
  );
}
