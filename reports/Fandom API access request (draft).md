# Fandom API access request (draft, for Martin to send)

Send it from the Pulse Gaming email through Fandom's contact form: https://www.fandom.com/contact, choosing "Partnerships / API" or "Other".

---

**Subject:** Request for approved bot access to image files, for credited use in gaming videos

Hello,

We run Pulse Gaming, a gaming news and documentary channel on YouTube (https://www.youtube.com/@PulseGMG). We'd like to show official in-game logos, signs and screenshots from a few Fandom wikis when our videos name them: for example a brand or a place in Grand Theft Auto VI, credited to the wiki on screen.

We read pages only through the MediaWiki API (api.php), which your robots.txt allows. We honour each wiki's rules and send no more than one request every 1.5 seconds. Our tool identifies itself with a descriptive User-Agent. Each picture is fetched once, cached, and credited wherever it appears.

The trouble is that the image host, static.wikia.nocookie.net, answers our identified client with a browser challenge. We don't want to get around that. Instead, we'd like to ask whether Fandom offers approved access for a low-volume, identified tool like ours: an allow-listed User-Agent, an API key, or another route you prefer.

What we would use:

- **Wikis:** mainly GTA Wiki, plus the Elden Ring, Cyberpunk, Resident Evil and Fallout wikis.
- **Images:** only official artwork, in-game logos and signs, and in-game screenshots. Never fan art or fan edits, which we filter out by reading each file page.
- **Volume:** a few hundred images a month at most, each cached after one download.
- **Credit:** "Image: [wiki name] (Fandom)" shown on screen whenever an image appears.

We're glad to follow any terms you set, and to change how we credit.

Thank you for considering it.

The Pulse Gaming team

---

**Notes for Martin**

- It signs off as "The Pulse Gaming team" with no personal name, following Pulse's no-personal-details rule and C:\Claude\FACTS.md.
- If they say yes, send me what they give you (an allow-listed User-Agent or a key). I'll put it in the Mac's settings, never in the code, and switch the crawler over.
