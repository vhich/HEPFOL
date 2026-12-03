"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { CHANNELS_BY_ID } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { Copy, Plus, SquareText, Trash2 } from "lucide-react";

export default function ContentsPage() {
  const posts = useWorkspaceStore((state) => state.posts);
  const deletePost = useWorkspaceStore((state) => state.deletePost);
  const openComposer = useUiStore((state) => state.openComposer);

  const handleCopy = async (content: string) => {
    await navigator.clipboard.writeText(content);
    toast.add({ type: "success", title: "Copied post to clipboard" });
  };

  return (
    <section className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Contents</h1>
          <p className="text-sm text-muted-foreground">
            Review and copy your drafts. They’re saved in this browser only.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => openComposer("generate_post")}
          className="gap-2"
        >
          <Plus className="size-4" />
          New post
        </Button>
      </div>

      {posts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center">
          <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
            <SquareText className="size-6" />
          </div>
          <h2 className="font-heading text-lg font-medium">No drafts yet</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Upload audio or video to generate platform-native drafts, or write a
            post from scratch.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={() => openComposer("generate_post")}
              className="gap-2"
            >
              <Plus className="size-4" />
              Generate from media
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => openComposer("create_post")}
            >
              Create from scratch
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => {
            const meta = CHANNELS_BY_ID[post.channel];
            const Icon = meta?.icon;

            return (
              <article
                key={post.id}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {meta && Icon && (
                        <span
                          className={cn(
                            "grid size-7 place-items-center rounded-lg",
                            meta.iconBackground,
                            meta.iconForeground,
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                      )}
                      <span className="text-sm font-semibold">{post.label}</span>
                    </div>

                    <span className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">
                      {post.status}
                    </span>
                  </div>

                  <p className="line-clamp-5 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                    {post.content}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                  <span className="text-xs text-muted-foreground">
                    {new Date(post.createdAt).toLocaleDateString()}
                  </span>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Copy post"
                      onClick={() => void handleCopy(post.content)}
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete post"
                      onClick={() => deletePost(post.id)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
