# Client Showcase setup

This is a working copy for review. Do not deploy until the Google Drive and flip-PDF limitations below are accepted and tested.

1. Copy the changed `admin.html` and new `showcase*` files into the website root. Keep your own backup of admin.html first.
2. In the existing Supabase project, review and run `showcase-setup.sql` in SQL Editor. This creates separate tables and policies. The policies trust all authenticated users, matching the existing admin access model; disable public signups and verify only intended admins can sign in.
3. Deploy the files to the same website origin as `config.js`, over HTTPS. Sign into the existing admin, select Client Showcase, edit a preset and create a client. Configure Instagram, Google Reviews and WhatsApp in each preset or client. Links must be valid HTTPS links; Drive files must allow access to anyone with the link.
4. Open a link in a private browser and check its videos and PDFs. Open admin activity after waiting at least 15 seconds. Test disabling the link.

Important limitations: Google Drive previews use Google's embedded viewer. They are not an animated flipbook. PDF opening is tracked, not individual pages. Video opens are tracked separately. YouTube playback starts and approximate progress milestones are tracked when the YouTube API is available; Google Drive playback progress cannot be measured. The YouTube integration requires real-browser testing. Foreground time is sampled and approximate. Activity is per share link, which can be forwarded. Analytics writes are best-effort and can fail or be blocked. Cover images require a direct HTTPS image URL. This package does not add a preset photo or example media. Public event writes are not rate limited by this schema; add rate limits and retention controls before high-volume production. Direct Google Drive links can be blocked by Drive policies or file settings. Do not store confidential material in an unlisted link.
