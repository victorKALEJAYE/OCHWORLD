# Google and Apple sign-in

The website is ready. Each button appears by itself, within about a minute, once its service is switched on in Supabase. Keys go in Supabase only: never in chat, Vercel or git.

Both services need this return address:

    https://rtosuaubgdeilywnefla.supabase.co/auth/v1/callback

## Supabase return addresses (once)

Supabase → Authentication → URL Configuration:

- Site URL: `https://ochworld-h1qw.vercel.app`
- Redirect URLs: `https://ochworld-h1qw.vercel.app/**`

Add the custom domain to both when there is one.

## Google (free)

1. Google Cloud Console → Google Auth Platform → Get started: app name OCHWORLD, support email, External.
2. Clients → Create client → Web application.
   - Authorized JavaScript origins: `https://ochworld-h1qw.vercel.app`
   - Authorized redirect URIs: the return address above.
3. Supabase → Authentication → Sign In / Providers → Google: switch on, paste the Client ID and Client Secret, Save.
4. Google Auth Platform → Audience → Publish app. Until then only test users can sign in.

## Apple (needs the Apple Developer Program, a yearly fee)

1. developer.apple.com → Certificates, Identifiers & Profiles: create an App ID with "Sign in with Apple", then a Services ID.
2. In the Services ID set the domain `rtosuaubgdeilywnefla.supabase.co` and the return address above.
3. Create a Sign in with Apple key and download the .p8 file (Apple gives it once).
4. Supabase → Providers → Apple: switch on, enter the Services ID and the generated secret.

Apple's secret expires after at most 6 months, so it has to be made again before then or Apple sign-in stops.
