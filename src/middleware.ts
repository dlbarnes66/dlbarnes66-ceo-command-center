import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isApp = createRouteMatcher(["/app(.*)"]);
const isOnboarding = createRouteMatcher(["/onboarding(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  // Onboarding must accept "pending" sessions (signed in, but no workspace chosen
  // yet). Clerk treats those as signed out by default, which caused a redirect
  // loop between /app and /sign-in that showed up as a blank page.
  if (isOnboarding(req)) {
    const { userId, redirectToSignIn } = await auth({ treatPendingAsSignedOut: false });
    if (!userId) return redirectToSignIn();
    return;
  }
  if (isApp(req)) {
    const { userId, redirectToSignIn } = await auth({ treatPendingAsSignedOut: false });
    if (!userId) return redirectToSignIn();
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
