"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthStore } from "@/stores/auth-store";
import { ChevronDown, LogOut, Mail, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function UserMenu() {
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleLogout = () => {
    startTransition(async () => {
      await signOut();
      router.replace("/auth/signin");
      router.refresh();
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="Open account menu"
            className="flex items-center gap-2 rounded-full border border-border/70 bg-background py-1 pl-1 pr-2 transition-colors hover:bg-muted"
          >
            <Avatar size="sm">
              <AvatarImage src={user?.avatarUrl ?? ""} alt="user avatar" />
              <AvatarFallback>{user?.initials ?? "HE"}</AvatarFallback>
            </Avatar>
            <span className="hidden max-w-32 truncate text-xs font-medium sm:block">
              {user?.fullName ?? "Account"}
            </span>
            <ChevronDown
              className="size-3.5 text-muted-foreground"
              aria-hidden
            />
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">
            {user?.fullName ?? "Hepfol user"}
          </DropdownMenuLabel>
          <DropdownMenuItem disabled className="opacity-100">
            <Mail className="text-muted-foreground" aria-hidden />
            <span className="truncate text-xs text-muted-foreground">
              {user?.email || "No email available"}
            </span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => router.push("/dashboard/home")}>
            <UserRound aria-hidden />
            Dashboard
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          variant="destructive"
          onClick={handleLogout}
          disabled={isPending}
        >
          <LogOut aria-hidden />
          {isPending ? "Signing out..." : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
