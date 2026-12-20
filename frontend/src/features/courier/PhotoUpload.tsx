import { tr } from "../../i18n";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { photos, uploadToStorage, uploadUrl } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { ErrorBox } from "../../components/ui";

/**
 * Delivery proof. The file goes straight from the phone to object storage via a
 * presigned URL; our services never handle the bytes. The storage event then
 * triggers the AI check, and we poll until the verdict arrives.
 */
export function PhotoUpload({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) { setPreview(undefined); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awaiting, setAwaiting] = useState<string>();
  const list = useQuery({
    queryKey: ["photos", orderId],
    queryFn: () => photos(orderId),
    refetchInterval: (q) => (q.state.data?.[0]?.status === "PENDING" || awaiting || q.state.status === "error" ? 1_500 : false),
  });
  const latest = list.data?.[0];

  useEffect(() => {
    if (awaiting && list.data?.some(photo => photo.id === awaiting)) setAwaiting(undefined);
    if (latest?.status === "VERIFIED") queryClient.invalidateQueries({ queryKey: ["courier-orders"] });
  }, [latest?.status, queryClient, awaiting, list.data]);

  async function send() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const target = await uploadUrl(orderId, file.type || "image/jpeg");
      setAwaiting(target.photoId);
      await uploadToStorage(target, file);
      void list.refetch();
      setFile(undefined);
    } catch (err) {
      setError(err instanceof Error && !("status" in err) ? err.message : errorMessage(err));
      void list.refetch();
    } finally {
      setBusy(false);
    }
  }

  const checking = busy || !!awaiting || latest?.status === "PENDING";
  return (
    <div className="space-y-2">
      {!checking && latest?.status === "REJECTED" && (
        <div className="flex items-start gap-2 rounded-[var(--radius-field)] bg-danger-tint px-4 py-3 text-sm font-medium text-danger-hover">
          <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden /> {tr("Photo rejected:")} {latest.reason}{tr(". Please take another one.")}
        </div>
      )}
      {latest?.status === "VERIFIED" && (
        <div className="flex items-center gap-2 rounded-[var(--radius-field)] bg-action-tint px-4 py-3 text-sm font-medium">
          <CircleCheck className="size-4 text-action" aria-hidden /> {tr("Photo verified, order delivered.")}
        </div>
      )}
      {checking && (
        <div className="flex items-center gap-2 text-sm text-muted" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> {busy ? tr("Uploading…") : tr("Checking photo… You can retry if verification times out.")}
        </div>
      )}
      {(error || list.error) && <ErrorBox>{error || errorMessage(list.error)}</ErrorBox>}
      {latest?.status !== "VERIFIED" && !checking && (
        <div className="space-y-3">
          {preview && <img className="max-h-64 rounded-2xl object-contain" src={preview} alt={tr("Delivery preview")} />}
          {file && <button type="button" className="btn btn-primary" onClick={send}>{tr("Send photo")}</button>}
          <label className="block">
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="peer sr-only"
              onChange={(event) => {
                const next = event.target.files?.[0];
                if (next) { setFile(next); setError(null); }
                event.target.value = "";
              }} />
            <span className="btn btn-primary btn-lg w-full cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-action">
              <Camera className="size-5" aria-hidden /> {file ? tr("Retake photo") : tr("Take delivery photo")}
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
