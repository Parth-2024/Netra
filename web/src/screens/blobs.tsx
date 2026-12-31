import { useEffect, useState } from "react";

export function useBlobUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

export function BlobImage({ blob }: { blob: Blob | null }) {
  const url = useBlobUrl(blob);
  return url ? <img src={url} alt="" /> : <span className="no-photo" aria-hidden="true" />;
}
