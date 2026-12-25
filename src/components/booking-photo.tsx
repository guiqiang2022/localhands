"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useAuth } from "./auth-provider";

export function BookingPhoto({
  bookingId,
  alt,
}: {
  bookingId: string;
  alt: string;
}) {
  const { getIdToken } = useAuth();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    (async () => {
      try {
        const token = await getIdToken();
        const response = await fetch(
          `/api/bookings/${encodeURIComponent(bookingId)}/photo`,
          {
            headers: { authorization: `Bearer ${token}` },
            cache: "no-store",
          },
        );
        if (!response.ok) {
          if (active) setObjectUrl(null);
          return;
        }
        const blob = await response.blob();
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      } catch {
        if (active) setObjectUrl(null);
      }
    })();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [bookingId, getIdToken]);

  if (!objectUrl) return null;
  return (
    <Image
      src={objectUrl}
      alt={alt}
      width={360}
      height={240}
      unoptimized
      className="booking-photo"
    />
  );
}
