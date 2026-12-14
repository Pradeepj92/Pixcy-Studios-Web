# Client showcase

The six presets and admin-only tables exist in the Pixcy Supabase project. The website remains on a draft branch; release requires a real admin-login test.

For each saved client, use **Prepare albums** in Client Showcase. This performs one-time conversion of each Google Drive PDF into JPEG pages in the private `showcase-previews` bucket. Keep the admin page open until conversion finishes. The unlisted link can then show these smaller pages without downloading the full PDF. Changing a Drive link clears its prepared manifest. The original PDF remains in Drive. The current limit is 500 pages per album, 100 MB source PDF and 2 MB per prepared JPEG.

The preview service checks the enabled client token and manifest before serving a page. Admin login and the existing admin role are required to prepare or manage content. Disabling a client blocks future server requests; a visitor may retain already downloaded pages.

Real tests: the studio's 44 MB, 93-page album was converted to 8.8 MB of images. In a 390px browser test, the viewer opened the prepared first page, detected a page-turn animation, displayed page 2 and zoomed to 125%. An invalid token and a disabled client were denied. Admin conversion logic passed a simulated two-page test; the authenticated admin UI and preparation endpoint still need end-to-end testing.

Tracking counts opens and YouTube playback milestones where available. Drive playback progress is unavailable. Activity is approximate and a link can be forwarded. Plan retention and rate limits for event and asset endpoints before a high-volume launch. Prepared files consume storage and bandwidth; inspect the account quota before processing many albums.
