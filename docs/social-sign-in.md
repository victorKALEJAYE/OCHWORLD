# Google sign-in

The website is ready. The Google button appears by itself, within about a minute, once Google is switched on in Supabase. Keys go in Supabase only: never in chat, Vercel or git.

Google needs this return address:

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

## If people land on "localhost" after choosing their Google account

The Site URL above is still `http://localhost:3000` (Supabase's default), or the Redirect URL is missing. Fix both.
