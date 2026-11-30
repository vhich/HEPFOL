/** Normalized profile shape used across the app (Supabase user → UI model). */
export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  initials: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  role: string | null;
};

export type AuthStatus = "loading" | "authenticated" | "anonymous";

function buildInitials(fullName: string, email: string): string {
  const source = fullName.trim() || email.split("@")[0] || "?";
  const initials = source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return initials || "?";
}

type SupabaseUserLike = {
  id: string;
  email?: string | null;
  role?: string | null;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

/** Maps a Supabase user into the flat `AuthUser` the UI consumes. */
export function mapSupabaseUser(user: SupabaseUserLike): AuthUser {
  const metadata = user.user_metadata ?? {};
  const email = user.email ?? "";

  const rawFullName =
    typeof metadata.full_name === "string"
      ? metadata.full_name
      : typeof metadata.name === "string"
        ? metadata.name
        : "";

  const rawAvatar =
    typeof metadata.avatar_url === "string"
      ? metadata.avatar_url
      : typeof metadata.picture === "string"
        ? metadata.picture
        : null;

  return {
    id: user.id,
    email,
    fullName: rawFullName || email.split("@")[0] || "Hepfol user",
    initials: buildInitials(rawFullName, email),
    avatarUrl: rawAvatar,
    emailVerified: Boolean(user.email_confirmed_at),
    role: user.role ?? null,
  };
}
