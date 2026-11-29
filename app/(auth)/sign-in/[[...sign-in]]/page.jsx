import { SignIn } from "@clerk/nextjs";
import { isClerkEnabled } from "@/lib/clerk";

export default function Page() {
  if (!isClerkEnabled()) {
    return (
      <div className="text-center p-6 text-muted-foreground">
        Authentication is not configured yet. Add Clerk API keys to enable sign-in.
      </div>
    );
  }
  return <SignIn />;
}
