import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { SiteLayout } from "@/components/site/SiteLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { listLearnerEmails } from "@/lib/users.functions";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Shield, Users, Flag, Plus, Trash2, Upload, Trophy, Pencil, ChevronRight, ImagePlus } from "lucide-react";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin Console — Cybernetix Avenue" },
      { name: "description", content: "Manage learners, CTF challenges and flag submissions in the Cybernetix Avenue admin console." },
      { property: "og:title", content: "Admin Console — Cybernetix Avenue" },
      { property: "og:description", content: "Administration tools for Cybernetix Avenue learners, challenges and submissions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

interface ProfileRow {
  user_id: string;
  username: string | null;
  display_name: string | null;
  country: string | null;
  created_at: string;
}

interface RoleRow {
  user_id: string;
  role: "admin" | "moderator" | "learner";
}

interface SubmissionRow {
  id: string;
  user_id: string;
  lab_name: string;
  
  is_correct: boolean;
  points_awarded: number;
  created_at: string;
}

interface ChallengeRow {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  difficulty: string;
  points: number;
  flag: string;
  hint: string | null;
  file_url: string | null;
  is_active: boolean;
  created_at: string;
}

interface GalleryImage {
  name: string;
  url: string;
}

function AdminPage() {
  const { user, isAdmin, loading, refreshRoles } = useAuth();
  const navigate = useNavigate();
  const loadEmails = useServerFn(listLearnerEmails);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [subs, setSubs] = useState<SubmissionRow[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [tab, setTab] = useState<"users" | "submissions" | "challenges" | "gallery">("users");
  const [userQuery, setUserQuery] = useState("");
  const [chalQuery, setChalQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChallengeRow | null>(null);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryBusy, setGalleryBusy] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate({ to: "/auth" });
      return;
    }
    if (!isAdmin) {
      toast.error("Admin access required");
      navigate({ to: "/dashboard" });
    }
  }, [user, isAdmin, loading, navigate]);

  const loadGallery = async () => {
    setGalleryLoading(true);
    const { data, error } = await supabase.storage
      .from("gallery-images")
      .list("", { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    if (error) {
      toast.error("Could not load gallery photos");
      setGalleryLoading(false);
      return;
    }
    const imageFiles = (data ?? []).filter((file) => Boolean(file.id));
    const signedImages = await Promise.all(
      imageFiles.map(async (file): Promise<GalleryImage | null> => {
        const { data: signed, error: signedError } = await supabase.storage
          .from("gallery-images")
          .createSignedUrl(file.name, 60 * 60);
        return signedError || !signed ? null : { name: file.name, url: signed.signedUrl };
      }),
    );
    setGalleryImages(signedImages.filter((image): image is GalleryImage => image !== null));
    setGalleryLoading(false);
  };

  const uploadGalleryPhotos = async () => {
    if (galleryFiles.length === 0) return;
    setGalleryBusy(true);
    try {
      for (const [index, file] of galleryFiles.entries()) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-") || "image";
        const path = `${Date.now()}-${index}-${safeName}`;
        const { error } = await supabase.storage.from("gallery-images").upload(path, file);
        if (error) throw error;
      }
      toast.success(`${galleryFiles.length} photo${galleryFiles.length === 1 ? "" : "s"} uploaded`);
      setGalleryFiles([]);
      await loadGallery();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload photos");
    } finally {
      setGalleryBusy(false);
    }
  };

  const deleteGalleryPhoto = async (image: GalleryImage) => {
    if (!confirm(`Delete ${image.name} from the gallery?`)) return;
    const { error } = await supabase.storage.from("gallery-images").remove([image.name]);
    if (error) return toast.error("Could not delete this photo");
    toast.success("Gallery photo deleted");
    await loadGallery();
  };

  const loadData = async () => {
    const [{ data: p }, { data: r }, { data: s }, { data: c }] = await Promise.all([
      supabase.from("profiles").select("user_id, username, display_name, country, created_at").order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
      supabase.from("flag_submissions").select("*").order("created_at", { ascending: false }).limit(1000),
      supabase.from("ctf_challenges").select("*").order("created_at", { ascending: false }),
    ]);
    setProfiles(p ?? []);
    setRoles((r ?? []) as RoleRow[]);
    setSubs((s ?? []) as SubmissionRow[]);
    setChallenges((c ?? []) as ChallengeRow[]);
    loadEmails()
      .then((rows) => setEmails(Object.fromEntries(rows.map((e) => [e.id, e.email ?? ""]))))
      .catch(() => {});
  };

  useEffect(() => {
    if (isAdmin) {
      loadData();
      loadGallery();
    }
  }, [isAdmin]);

  const rolesFor = (uid: string) => roles.filter((r) => r.user_id === uid).map((r) => r.role);
  const subsFor = (uid: string) => subs.filter((s) => s.user_id === uid);
  const pointsFor = (uid: string) =>
    subsFor(uid).filter((s) => s.is_correct).reduce((sum, s) => sum + s.points_awarded, 0);
  const filteredProfiles = profiles.filter((p) => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.username ?? "").toLowerCase().includes(q) ||
      (p.display_name ?? "").toLowerCase().includes(q) ||
      (emails[p.user_id] ?? "").toLowerCase().includes(q) ||
      p.user_id.toLowerCase().includes(q)
    );
  });
  const filteredChallenges = challenges.filter((c) => {
    const q = chalQuery.trim().toLowerCase();
    if (!q) return true;
    return c.title.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
  });

  const toggleAdmin = async (uid: string) => {
    const has = rolesFor(uid).includes("admin");
    if (has) {
      const { error } = await supabase.from("user_roles").delete().eq("user_id", uid).eq("role", "admin");
      if (error) return toast.error(error.message);
      toast.success("Admin role removed");
    } else {
      const { error } = await supabase.from("user_roles").insert({ user_id: uid, role: "admin" });
      if (error) return toast.error(error.message);
      toast.success("Admin role granted");
    }
    await loadData();
    if (uid === user?.id) await refreshRoles();
  };

  const deleteChallenge = async (id: string) => {
    if (!confirm("Delete this challenge?")) return;
    const { error } = await supabase.from("ctf_challenges").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Challenge deleted");
    loadData();
  };

  const toggleActive = async (c: ChallengeRow) => {
    const { error } = await supabase.from("ctf_challenges").update({ is_active: !c.is_active }).eq("id", c.id);
    if (error) return toast.error(error.message);
    loadData();
  };

  if (loading || !isAdmin) {
    return (
      <SiteLayout>
        <div className="mx-auto max-w-7xl px-4 py-16 font-mono text-sm text-muted-foreground">$ verifying access…</div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="mb-7">
          <p className="mb-2 font-mono text-xs text-terminal">$ sudo ./admin --console</p>
          <h1 className="flex items-center gap-3 text-3xl font-bold sm:text-4xl">
            <Shield className="h-7 w-7 text-terminal" /> Admin panel
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
            Manage learner accounts, CTF challenges, and flag submissions.
          </p>
        </div>

        <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Stat label="Users" value={profiles.length.toString()} />
          <Stat label="Admins" value={roles.filter((r) => r.role === "admin").length.toString()} />
          <Stat label="Challenges" value={challenges.length.toString()} />
          <Stat label="Submissions" value={subs.length.toString()} />
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">Academy management</h2>
          <div className="grid gap-2">
            <AdminSectionButton
              active={tab === "users"}
              onClick={() => setTab("users")}
              icon={<Users className="h-5 w-5" />}
              label="Users & account details"
              count={profiles.length}
            />
            <AdminSectionButton
              active={tab === "challenges"}
              onClick={() => setTab("challenges")}
              icon={<Trophy className="h-5 w-5" />}
              label="Challenges & flag setup"
              count={challenges.length}
            />
            <AdminSectionButton
              active={tab === "submissions"}
              onClick={() => setTab("submissions")}
              icon={<Flag className="h-5 w-5" />}
              label="Flag submissions"
              count={subs.length}
            />
            <AdminSectionButton
              active={tab === "gallery"}
              onClick={() => setTab("gallery")}
              icon={<ImagePlus className="h-5 w-5" />}
              label="Gallery photos"
              count={galleryImages.length}
            />
          </div>
        </div>

        {tab === "users" && (
          <div className="space-y-4">
            <Input
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Search users by name, handle or id…"
              className="max-w-sm font-mono text-sm"
            />
            <div className="rounded-lg border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30 font-mono text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">User</th>
                    <th className="text-left p-3">Country</th>
                    <th className="text-left p-3">Roles</th>
                    <th className="text-left p-3">Solves</th>
                    <th className="text-left p-3">Points</th>
                    <th className="text-left p-3">Joined</th>
                    <th className="text-right p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredProfiles.map((p) => {
                    const ur = rolesFor(p.user_id);
                    const mySubs = subsFor(p.user_id);
                    const open = expanded === p.user_id;
                    return (
                      <>
                        <tr key={p.user_id} className="hover:bg-muted/20">
                          <td className="p-3">
                            <div className="font-medium">{p.display_name || p.username || "—"}</div>
                            <div className="text-xs text-muted-foreground font-mono">@{p.username ?? "?"}</div>
                            <div className="text-xs text-muted-foreground">{emails[p.user_id] || "—"}</div>
                          </td>
                          <td className="p-3 text-muted-foreground">{p.country || "—"}</td>
                          <td className="p-3">
                            <div className="flex gap-1 flex-wrap">
                              {ur.map((r) => (
                                <Badge
                                  key={r}
                                  variant="outline"
                                  className={`font-mono text-xs ${r === "admin" ? "border-warning/40 text-warning" : "border-primary/40 text-terminal"}`}
                                >
                                  {r}
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="p-3 font-mono text-xs">{mySubs.filter((s) => s.is_correct).length}/{mySubs.length}</td>
                          <td className="p-3 font-mono text-xs text-terminal">{pointsFor(p.user_id)}</td>
                          <td className="p-3 text-xs text-muted-foreground font-mono">
                            {new Date(p.created_at).toLocaleDateString()}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setExpanded(open ? null : p.user_id)}
                              className="font-mono text-xs"
                            >
                              {open ? "hide" : "details"}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => toggleAdmin(p.user_id)} className="font-mono text-xs ml-2">
                              {ur.includes("admin") ? "Revoke admin" : "Grant admin"}
                            </Button>
                          </td>
                        </tr>
                        {open && (
                          <tr key={`${p.user_id}-details`} className="bg-muted/10">
                            <td colSpan={7} className="p-4">
                              <div className="grid gap-4 md:grid-cols-2">
                                <div className="text-xs font-mono space-y-1">
                                  <div><span className="text-muted-foreground">user id:</span> {p.user_id}</div>
                                  <div><span className="text-muted-foreground">handle:</span> @{p.username ?? "?"}</div>
                                  <div><span className="text-muted-foreground">email:</span> {emails[p.user_id] || "—"}</div>
                                  <div><span className="text-muted-foreground">name:</span> {p.display_name ?? "—"}</div>
                                  <div><span className="text-muted-foreground">country:</span> {p.country ?? "—"}</div>
                                  <div><span className="text-muted-foreground">joined:</span> {new Date(p.created_at).toLocaleString()}</div>
                                </div>
                                <div>
                                  <div className="text-xs font-mono text-muted-foreground mb-2">recent submissions</div>
                                  {mySubs.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">No submissions yet.</p>
                                  ) : (
                                    <ul className="space-y-1 max-h-48 overflow-y-auto">
                                      {mySubs.slice(0, 25).map((s) => (
                                        <li key={s.id} className="flex items-center justify-between text-xs font-mono">
                                          <span>{s.lab_name}</span>
                                          <span className={s.is_correct ? "text-terminal" : "text-destructive"}>
                                            {s.is_correct ? `✓ +${s.points_awarded}` : "✗"}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                  {filteredProfiles.length === 0 && (
                    <tr><td colSpan={7} className="p-8 text-center text-sm text-muted-foreground">No users match that search.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "challenges" && (
          <div className="space-y-6">
            <ChallengeForm
              key={editing?.id ?? "new"}
              editing={editing}
              onDone={() => { setEditing(null); loadData(); }}
              onCancel={() => setEditing(null)}
            />
            <Input
              value={chalQuery}
              onChange={(e) => setChalQuery(e.target.value)}
              placeholder="Search challenges by title, slug or category…"
              className="max-w-sm font-mono text-sm"
            />
            <div className="rounded-lg border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30 font-mono text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">Title</th>
                    <th className="text-left p-3">Category</th>
                    <th className="text-left p-3">Difficulty</th>
                    <th className="text-left p-3">Points</th>
                    <th className="text-left p-3">Flag</th>
                    <th className="text-left p-3">Hint</th>
                    <th className="text-left p-3">File</th>
                    <th className="text-left p-3">Status</th>
                    <th className="text-right p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredChallenges.slice(0, 200).map((c) => (
                    <tr key={c.id} className="hover:bg-muted/20">
                      <td className="p-3">
                        <div className="font-medium">{c.title}</div>
                        <div className="text-xs text-muted-foreground font-mono">{c.slug}</div>
                      </td>
                      <td className="p-3 font-mono text-xs">{c.category}</td>
                      <td className="p-3 font-mono text-xs">{c.difficulty}</td>
                      <td className="p-3 font-mono text-xs text-terminal">{c.points}</td>
                      <td className="p-3 font-mono text-xs text-muted-foreground truncate max-w-[160px]">{c.flag}</td>
                      <td className="p-3 text-xs text-muted-foreground truncate max-w-[160px]">{c.hint || "—"}</td>
                      <td className="p-3 text-xs">
                        {c.file_url ? (
                          <a href={c.file_url} target="_blank" rel="noreferrer" className="text-terminal underline font-mono">download</a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3">
                        <button
                          onClick={() => toggleActive(c)}
                          className={`font-mono text-xs px-2 py-1 rounded border ${c.is_active ? "border-terminal/40 text-terminal" : "border-muted text-muted-foreground"}`}
                        >
                          {c.is_active ? "active" : "hidden"}
                        </button>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => { setEditing(c); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                          className="font-mono text-xs"
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => deleteChallenge(c.id)} className="font-mono text-xs ml-2">
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {filteredChallenges.length === 0 && (
                    <tr><td colSpan={9} className="p-8 text-center text-sm text-muted-foreground">No challenges found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "gallery" && (
          <div className="space-y-6">
            <form
              className="space-y-4 rounded-lg border border-border bg-card p-5 sm:p-6"
              onSubmit={(event) => {
                event.preventDefault();
                void uploadGalleryPhotos();
              }}
            >
              <div className="flex items-center gap-2">
                <ImagePlus className="h-5 w-5 text-terminal" />
                <h2 className="font-mono text-sm">$ ./gallery --upload-photos</h2>
              </div>
              <div className="space-y-2">
                <Label htmlFor="gallery-photo-files" className="font-mono text-xs">Choose photos</Label>
                <Input
                  id="gallery-photo-files"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  onChange={(event) => {
                    setGalleryFiles(Array.from(event.currentTarget.files ?? []));
                    event.currentTarget.value = "";
                  }}
                />
                <p className="text-xs text-muted-foreground">JPEG, PNG, WebP or GIF · up to 15 MB per photo</p>
                {galleryFiles.length > 0 && (
                  <p className="break-words text-xs text-muted-foreground">
                    {galleryFiles.map((file) => file.name).join(", ")}
                  </p>
                )}
              </div>
              <Button type="submit" disabled={galleryBusy || galleryFiles.length === 0} className="font-mono">
                <Upload className="mr-2 h-4 w-4" />
                {galleryBusy ? "Uploading…" : `Upload ${galleryFiles.length || "photos"}`}
              </Button>
            </form>

            <div>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Current gallery photos</h2>
              {galleryLoading ? (
                <p className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">Loading photos…</p>
              ) : galleryImages.length === 0 ? (
                <p className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">No photos uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {galleryImages.map((image) => (
                    <figure key={image.name} className="overflow-hidden rounded-lg border border-border bg-card">
                      <img src={image.url} alt={image.name} width={720} height={540} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                      <figcaption className="flex min-w-0 items-center justify-between gap-2 p-3">
                        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{image.name}</span>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Delete ${image.name}`} onClick={() => void deleteGalleryPhoto(image)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}


        {tab === "submissions" && (
          <div className="rounded-lg border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 font-mono text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left p-3">User</th>
                  <th className="text-left p-3">Lab</th>
                  <th className="text-left p-3">Result</th>
                  <th className="text-left p-3">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {subs.map((s) => {
                  const p = profiles.find((x) => x.user_id === s.user_id);
                  return (
                    <tr key={s.id} className="hover:bg-muted/20">
                      <td className="p-3 font-mono text-xs">@{p?.username ?? s.user_id.slice(0, 8)}</td>
                      <td className="p-3">{s.lab_name}</td>
                      <td className="p-3">
                        {s.is_correct ? (
                          <span className="font-mono text-xs text-terminal">✓ +{s.points_awarded}</span>
                        ) : (
                          <span className="font-mono text-xs text-destructive">✗ wrong</span>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground font-mono">
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
                {subs.length === 0 && (
                  <tr><td colSpan={5} className="p-8 text-center text-sm text-muted-foreground">No submissions yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SiteLayout>
  );
}

function ChallengeForm({
  editing,
  onDone,
  onCancel,
}: {
  editing: ChallengeRow | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [slug, setSlug] = useState(editing?.slug ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [category, setCategory] = useState(editing?.category ?? "web");
  const [difficulty, setDifficulty] = useState(editing?.difficulty ?? "easy");
  const [points, setPoints] = useState(editing?.points ?? 100);
  const [flag, setFlag] = useState(editing?.flag ?? "");
  const [hint, setHint] = useState(editing?.hint ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!title || !slug || !description || !flag) {
      toast.error("Fill in all required fields");
      return;
    }
    setBusy(true);
    try {
      let file_url: string | null = editing?.file_url ?? null;
      if (file) {
        const path = `${slug}/${Date.now()}-${file.name}`;
        const { error: upErr } = await supabase.storage.from("ctf-files").upload(path, file);
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from("ctf-files").getPublicUrl(path);
        file_url = pub.publicUrl;
      }
      const payload = { title, slug, description, category, difficulty, points, flag, hint: hint || null, file_url };
      if (editing) {
        const { error } = await supabase.from("ctf_challenges").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast.success("Challenge updated");
      } else {
        const { error } = await supabase.from("ctf_challenges").insert({ ...payload, created_by: user.id });
        if (error) throw error;
        toast.success("Challenge uploaded");
        setTitle(""); setSlug(""); setDescription(""); setFlag(""); setHint(""); setFile(null); setPoints(100);
      }
      onDone();
    } catch (err: any) {
      toast.error(err.message ?? "Failed to save");
    } finally {
      setBusy(false);
    }
  };


  return (
    <form onSubmit={submit} className="rounded-lg border border-border bg-card p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Plus className="h-5 w-5 text-terminal" />
        <h2 className="font-mono text-sm">$ ./upload --new-challenge</h2>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label className="font-mono text-xs">Title *</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="SQL Injection 101" />
        </div>
        <div>
          <Label className="font-mono text-xs">Slug *</Label>
          <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} placeholder="sql-injection-101" />
        </div>
      </div>

      <div>
        <Label className="font-mono text-xs">Description *</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the challenge…" rows={3} />
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <div>
          <Label className="font-mono text-xs">Category</Label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
            <option value="web">web</option>
            <option value="crypto">crypto</option>
            <option value="pwn">pwn</option>
            <option value="reverse">reverse</option>
            <option value="forensics">forensics</option>
            <option value="osint">osint</option>
            <option value="misc">misc</option>
          </select>
        </div>
        <div>
          <Label className="font-mono text-xs">Difficulty</Label>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
            <option value="easy">easy</option>
            <option value="medium">medium</option>
            <option value="hard">hard</option>
            <option value="insane">insane</option>
          </select>
        </div>
        <div>
          <Label className="font-mono text-xs">Points</Label>
          <Input type="number" value={points} onChange={(e) => setPoints(parseInt(e.target.value) || 0)} />
        </div>
        <div>
          <Label className="font-mono text-xs">Flag *</Label>
          <Input value={flag} onChange={(e) => setFlag(e.target.value)} placeholder="flag{...}" className="font-mono" />
        </div>
      </div>

      <div>
        <Label className="font-mono text-xs flex items-center gap-2"><Upload className="h-3 w-3" /> Challenge file (optional)</Label>
        <Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        {file && <p className="text-xs text-muted-foreground mt-1 font-mono">{file.name} ({(file.size / 1024).toFixed(1)} KB)</p>}
      </div>

      <Button type="submit" disabled={busy} className="font-mono">
        {busy ? "Uploading…" : "Upload challenge"}
      </Button>
    </form>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-card px-3 py-4 text-center sm:px-5 sm:py-5">
      <div className="font-mono text-2xl font-bold text-terminal sm:text-3xl">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground sm:text-sm">{label}</div>
    </div>
  );
}

function AdminSectionButton({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      className={`h-auto w-full justify-between rounded-md border px-4 py-4 text-left transition-colors sm:px-5 ${
        active ? "border-primary/50 bg-primary/10" : "border-border bg-card hover:bg-muted/50"
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-terminal">
          {icon}
        </span>
        <span className="min-w-0 truncate font-medium">{label}</span>
      </span>
      <span className="ml-3 flex shrink-0 items-center gap-2 text-muted-foreground">
        <span className="font-mono text-xs">{count}</span>
        <ChevronRight className="h-4 w-4" />
      </span>
    </Button>
  );
}
