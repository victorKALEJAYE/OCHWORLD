"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { FormAlert, type AlertState } from "@/frontend/components/auth/form-alert";
import { Button } from "@/frontend/components/ui/button";
import { DOCUMENT_RULES, type DocumentKind } from "@/shared/onboarding/types";
import { uploadVerificationDocument, type UploadApi } from "@/frontend/client/media";
import { cancelUpload, finishUpload, startUpload } from "@/backend/media/actions";

const UPLOAD_API: UploadApi = { startUpload, finishUpload, cancelUpload };

/**
 * Uploads one verification document straight from the browser to the
 * PRIVATE bucket with a signed upload URL (server/media; the database checks
 * the role, document kind, type and size first) and records it. Nothing is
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
      if (outcome.status === "duplicate") setAlert({ type: "success", message: "That file is already attached." });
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
