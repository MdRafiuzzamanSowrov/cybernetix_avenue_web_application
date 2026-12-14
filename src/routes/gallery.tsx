import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site/SiteLayout";
import { supabase } from "@/integrations/supabase/client";

interface GalleryPhoto {
  name: string;
  url: string;
}

export const Route = createFileRoute("/gallery")({
  head: () => ({
    meta: [
      { title: "Gallery — Cybernetix_Avenue" },
      { name: "description", content: "Photos from events, training sessions and the Cybernetix team." },
      { property: "og:title", content: "Gallery — Cybernetix_Avenue" },
      { property: "og:description", content: "Photos from events, training sessions and the Cybernetix team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GalleryPage,
});

function GalleryPage() {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;

    const loadPhotos = async () => {
      const { data, error } = await supabase.storage
        .from("gallery-images")
        .list("", { limit: 100, sortBy: { column: "created_at", order: "desc" } });
      if (error) {
        if (active) setStatus("error");
        return;
      }

      const files = (data ?? []).filter((file) => Boolean(file.id));
      const resolved = await Promise.all(
        files.map(async (file): Promise<GalleryPhoto | null> => {
          const { data: signed, error: signedError } = await supabase.storage
            .from("gallery-images")
            .createSignedUrl(file.name, 60 * 60);
          return signedError || !signed ? null : { name: file.name, url: signed.signedUrl };
        }),
      );
      if (active) {
        setPhotos(resolved.filter((photo): photo is GalleryPhoto => photo !== null));
        setStatus("ready");
      }
    };

    void loadPhotos();
    return () => {
      active = false;
    };
  }, []);

  return (
    <SiteLayout>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <p className="mb-3 font-mono text-xs text-terminal">$ open /gallery</p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Gallery</h1>
          <p className="mt-4 text-muted-foreground">Moments from our events, trainings, and team.</p>
        </div>

        {status === "loading" ? (
          <p className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">Loading gallery…</p>
        ) : status === "error" ? (
          <p role="status" className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">Gallery photos are temporarily unavailable.</p>
        ) : photos.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">Photos from our community will appear here soon.</p>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo, index) => (
              <figure key={photo.name} className="overflow-hidden rounded-lg border border-border bg-card">
                <img
                  src={photo.url}
                  alt={photo.name}
                  width={720}
                  height={540}
                  loading={index === 0 ? "eager" : "lazy"}
                  fetchPriority={index === 0 ? "high" : "auto"}
                  className="aspect-[4/3] w-full object-cover"
                />
                <figcaption className="truncate px-4 py-3 text-sm text-muted-foreground">{photo.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ")}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </SiteLayout>
  );
}
