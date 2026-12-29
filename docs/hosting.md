# Putting it online for free

A phone only opens its camera on a page with `https`, so a phone over a bin needs a hosted copy. **Nothing is hosted yet.** These steps were rehearsed on one computer with a normal Postgres, not on the services below.

| Part | Service | Free plan, checked December 29, 2026 |
| --- | --- | --- |
| The app and its `https` address | [Vercel](https://vercel.com/docs/git) Hobby | For non-commercial use. It can't deploy from a private repository that belongs to an organization, so upload the code directly until this one is public. |
| The database | [Neon](https://neon.com/faqs/free-plan-limits-and-quotas) | 1 GB a project. It sleeps after five minutes and wakes by itself. At a limit it stops and doesn't bill. |

[Supabase](https://supabase.com/pricing) should work too. Its free plan allows two active projects and pauses one after a week without use.

## Settings

| Name | Value |
| --- | --- |
| `DATABASE_URL` | The database's address. Secret. Use the pooled one if there is a choice. |
| `MIGRATE` | `1`, so the tables are made and updated |
| `SETUP_CODE` | A random code of 16 characters or more. Secret. Without it, a hosted copy refuses to make its first operator, so a stranger can't claim it. |
| `DEMO` | Leave it out. It lets anyone act as anyone. |

Set the project's root folder to `platform` and include files outside it, because the app reads `CHANGELOG.md`.

## Who can see what

- **Anyone with the address** can open the sign-in page, the phone page, the release notes and the message format. They see no buildings or counts.
- **People you invite** see only their own buildings.
- **A phone** holds one camera's key. It can add items for that camera and nothing else. Make a new key on the Setup page to stop it.

## Connect a phone

1. Open the address, enter the setup code and choose a sign-in name and password.
2. Add a building, then a camera marked as real.
3. Open the phone link that appears, on the phone, in Safari or Chrome.
4. Tap "Start the camera", allow it, and leave the page open with the phone charging.
