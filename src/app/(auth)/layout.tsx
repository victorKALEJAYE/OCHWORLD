/**
 * Account pages. Sign-in has its own full-screen design (AuthShell); the
 * other account pages (sign-up, password, onboarding, invitations) share the
 * header + photo-panel layout in (classic)/layout.tsx.
 */
export default function AuthRootLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
