# Client Showcase setup

The Pixcy Supabase project has the showcase tables and the showcase-gateway and showcase-pdf services installed. The website code is in a draft branch and must be tested before release.

Access: the admin tables use the existing `public.is_admin()` role check. Anonymous client links access only the matching enabled collection through the gateway. Do not put private documents in unlisted links.

The admin can add YouTube or Google Drive video links and up to three public Google Drive PDF links. A PDF is streamed through showcase-pdf, with a 100 MB maximum. A 43,924,152-byte album passed the Google Drive PDF header test; full page rendering and mobile swipes have not yet been tested.

Tracking: link visits, video viewer opens, YouTube playback starts and progress milestones when the API is available, album opens and approximate foreground time. Drive video playback progress is not observable. Links may be forwarded, and blocked network calls can make activity counts incomplete. Public event writes do not yet have rate limits or retention. Configure those before production.

Before release: test login and client creation, copy and disable links, prove staff cannot see admin data, test YouTube and Drive video embeds, test flipbook rendering and swiping with real albums, check counts, verify mobile layout, and confirm that the site is still healthy. Seed useful, appropriately selected media for each preset and configure the three social links.

