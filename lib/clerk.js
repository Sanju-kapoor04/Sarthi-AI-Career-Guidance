/**
 * Returns true when Clerk has keys configured for production or is running
 * in development (where Clerk's keyless mode is supported).
 */
export function isClerkEnabled() {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }

  return Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
      process.env.CLERK_SECRET_KEY
  );
}
