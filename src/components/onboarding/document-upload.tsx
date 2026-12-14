"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { FormAlert, type AlertState } from "@/components/auth/form-alert";
import { Button } from "@/components/ui/button";
import { recordVerificationDocument } from "@/server/onboarding/actions";
import { DOCUMENT_RULES, type DocumentKind } from "@/shared/onboarding/types";
import { createClient } from "@/client/supabase";
import { uploadVerificationDocument, type UploadApi } from "@/client/media";
import { cancelUpload, finishUpload, startUpload } from "@/server/media/actions";

const UPLOAD_API: UploadApi = { startUpload, finishUpload, cancelUpload };

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Uploads one verification document straight from the browser to the
 * PRIVATE bucket with a signed upload URL (server/media; the database checks
 * the role, document kind, type and size first), then records it. Nothing is
 * kept in the browser afterwards.
 */
export function DocumentUpload({ organizationId, kind, label }: { organizationId: string; kind: DocumentKind; label: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<AlertState>(null);

  async function upload(file: File) {
    setAlert(null);
    setBusy(true);
    try {
      const outcome = await uploadVerificationDocument(UPLOAD_API, organizationId, kind, file);
      if (outcome.status === "error") return setAlert({ type: "error", message: outcome.message });
      if (outcome.status === "legacy") {
        const message = await legacyUpload(file);
        if (message) return setAlert({ type: "error", message });
      }
      if (outcome.status === "duplicate") setAlert({ type: "success", message: "That file is already attached." });
      router.refresh();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  /** Databases without migration 20: the old direct upload. Returns an error message, if any. */
  async function legacyUpload(file: File): Promise<string | null> {
    const ext = EXT[file.type];
    if (!ext) return "Use a PDF, JPG, PNG or WebP file.";
    const path = `${organizationId}/${crypto.randomUUID()}.${ext}`;
    const supabase = createClient();
    const { error } = await supabase.storage
      .from("verification-documents")
      .upload(path, file, { contentType: file.type, upsert: false, cacheControl: "0" });
    if (error) {
      console.error("document upload failed", error);
      return "The file couldn't be uploaded. Check your connection and try again.";
    }
    const result = await recordVerificationDocument({
      organizationId,
      kind,
      storagePath: path,
      fileName: file.name.slice(0, 200),
      mimeType: file.type,
      sizeBytes: file.size,
    });
    return result.ok ? null : result.message;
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
