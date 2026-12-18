# Comment-Alert

Userscript (LibreWolf + Violentmonkey): daily check of VitaKaninen's Nexus mods (Posts, Bugs) and Steam Workshop
items (comments). Runs only on steamcommunity.com (user visits it daily) and nexusmods.com (Cloudflare fallback and
live reads). Mods to check = URL list in Settings (`nc_urls`; defaults are the user's 13 mods as of 2026-12-05).
LibreWolf report 2026-12-05 (v0.6.0): Steam background requests all 200; Nexus background request got a 403 Cloudflare
challenge, the challenge tab opened, and the live-page read finished the check. Expect that tab daily.

Tests: serve this folder (`.claude/launch.json` "tests"), open `/tests/run.html`, expect `DONE 0 failed`.
`us-log` is synced from HoverZoom: never edit it here.

## Rules that prevent regressions
- Alerts are stored before items are marked seen; a tab is committed only after its pages are walked.
- A pages walk cut short sets `nc_deep`, so the next check ignores the "nothing new, stop" rule.
- A page without the expected elements is an error, never "no comments".
- Selectors are ID-based by user approval (not learned); the comment count is the cross-check.
- Own comments are always ignored (user removed the toggle, v0.3.0) and still marked seen.
- A bug's author is known only from ModBugReplyList; unknown author = alert, never ignore. An own
  reply in someone else's bug still alerts (order of names in that response is unverified).
- Alerts (user's design, v0.5.0): a banner on every Steam/Nexus page until dismissed; no background tabs.
  GM_notification was removed: it never displays for the user. Problems go to `⚠ Show last report` only.
- A tab never read before (no `nc_seen` entry) takes its existing items as seen, without alerts (no flood on add).
- Each new run first adds new mods to `nc_urls` (user, v0.7.0): Steam from `/my/myworkshopfiles/?numperpage=30`
  (signed-in; only the user's account is ever signed in), Nexus from the API by uploader id. `nc_known` holds every id
  ever found, so a mod the user removed is not re-added. Very first look (`nc_known` unset) = old mods, baseline;
  later finds get an empty `nc_seen` entry so their existing comments alert. A failed lookup warns, the check goes on.
- Pace (user was rate limited by Steam 2026-12, perhaps from ctrl-clicking 10 links, not this script): `STEAM_GAP` 15 s,
  Nexus 1.5 s; keep gap + 30 s timeout under `LOCK_MS`. One request per Steam item: the owner id is remembered in
  `nc_owners` (own found items = the user's id), item page read only when unknown or when render says `success:false`
  (what a wrong owner gets, verified). A 429 ends all Steam requests of that run; the rest resumes after `nc_failUntil`.
  Closing the tab mid-run is fine: `nc_run` resumes on a page load at least 5 min after the run started.
- Steam signs the user out several times a day (cause unknown; they suspect the VPN), so no automatic or manual check
  starts on a signed-out Steam page, and a signed-out answer to a background request stops the run without a failure
  backoff. Signed out, items with **zero comments have no thread area** and the Workshop list redirects to sign-in.
  Markers: classic pages `g_steamID = false`; newer pages (`/login`, `/app/N/workshop/`) SSR script
  `"loaderData":["{\"steamid\":\"0\"`. An unrecognised page counts as signed in, so a markup change cannot silently stop checks.
- Script never caused the 2026-12 Steam rate limit: 207 requests, 0 refused (user's log, 2026-12-16).
- Steam targets are read before Nexus, so a Cloudflare block cannot hold them up.
- Mentions (user, 2026-12-18: texts only, 128 chars is enough): alert on each type-3 notification newer than
  `nc_mentions` (max timestamp read) whose text matches /vita/i, skipping threads on the user's own items (the item
  check alerts those). First read ever = only the unread (`read: 0`) ones alert. Read at two moments: (1) **at once
  from the live DOM whenever the user opens a `/notifications` page** (v0.11.0, user: "things on the screen in front of
  me"), no request, no lock, not when signed out; (2) once per daily run, before the targets, one request (my
  assumption, not asked: catches mentions on days the page is not opened). A failure warns, never fails the run
  (watermark stays, next run catches up). If the page turns out to be reached by in-page navigation, (1) needs a URL watcher. Fetching the page does not
  mark notifications read (verified 2026-12-18). Non-Workshop threads link to the notifications page (thread URL unknown).
- Renamed in v0.6.0 (repo, file, `@name` "Nexus Check" → "Comment Alert"): the old install's update URL is dead, so the
  user reinstalls from the new raw URL and removes the old script. Storage keys keep their `nc_` prefix.
- `MAX_OPENS` stops a pass-but-still-blocked loop of challenge tabs.
- Never fetch from a challenge page to get around it; the user completes the check, then the live DOM is read.

## Verified 2026-11-25 (built-in pane, logged out)

**Nexus API** (`api.nexusmods.com/v2/graphql`, no Cloudflare, no login): `mods(filter:{uploaderId:[{value:"291742193",
op:EQUALS}]})` lists the user's mods (used for discovery); it has no mod comments or bugs. Mod name on the page:
`#pagetitle h1`, or `meta[property="og:title"]`.

**Steam "my workshop files"** (verified 2026-12-05, signed in): `/my/myworkshopfiles/` redirects to the profile's list;
signed out it redirects to the login page. Items `.workshopBrowseItems .workshopItem a[href*="filedetails/?id="]`,
title `.workshopItemTitle`, paging text `.workshopBrowsePagingInfo` "Showing 1-12 of 12 entries", pages `&p=N`.

**Posts** (`?tab=posts`): `li.comment#comment-N`, name `.comment-name a`, body `#comment-content-N`
(`.comment-content-text`), date `time[data-date]` (epoch s). Replies are `li.comment` nested in
`ol.comment-kids`, so use each comment's own head (`:scope >`), not a deep query.
`#comment-count[data-comment-count]` includes replies (2 = 1 + 1 reply). 10 threads a page; sticky first,
rest ordered by latest activity. Pages: `RH_CommentContainer.Send('page', N)`.

**Bugs** (`?tab=bugs`): `#tab-modbugs`; empty text "No issues reported at this time."; rows
`tr.mod-issue-row#issue_N[data-issue-id]`, title `a.issue-title`, `.table-bug-replies`, last post
`.table-bug-post time[data-date]`. No `li.comment`, **no reporter name**. Sorted by last post.
Reporter/replies: `POST /Core/Libs/Common/Widgets/ModBugReplyList`, body `issue_id=N` (response not seen;
`#mainissue_N`, `.repliesto_N` are referenced by the page's JS).
Page 2: `GET /Core/Libs/Common/Widgets/ModBugsTab?RH_ModBugsTab=id:M,game_id:G,page_size:10,page:2`.
Posts page 2 is presumably the same shape on `CommentContainer` (untested; items are in the page's inline script).

**Trap:** a mod with Bugs disabled (SkyUI 12604) serves the *Description* tab with 200 for `?tab=bugs`.
Check `.modtabs a[href*="tab=bugs"]` exists; its text carries the count (`Bugs 0`).

**Cloudflare:** pane challenged most navigations (title "Just a moment...", 403, text "Performing security
verification" or "Verifying you are human"). Even on a loaded page, `fetch` of the tabs and the site's own
widget XHRs got 403 challenges; one follow-up navigation passed. The user's earlier same-page fetch got 200
while the page was challenged. So passing a check does not guarantee background requests work: read the
**loaded tab's live DOM** too. Unknown for LibreWolf + `GM_xmlhttpRequest`.
Sample with bugs (not adult): skyrimspecialedition/mods/51614. Avoid adult mods (login).

**Steam Workshop (verified 2026-12-05, no Cloudflare):** item page `/sharedfiles/filedetails/?id=N` has
`.commentthread_area#commentthread_PublishedFile_Public_<ownerSteamID>_<N>_area` and `.workshopItemTitle`.
Comments: `POST /comment/PublishedFile_Public/render/<owner>/<N>/` body `start=S&count=50` → JSON
`{success, total_count (number), comments_html, timelastpost}`; newest first, flat (no replies). Each comment
`.commentthread_comment#comment_<id>`, author `.commentthread_author_link` (`/profiles/<id64>` or `/id/<vanity>`),
text `.commentthread_comment_text`, owner's own marked `.commentthread_workshop_authorbadge`. Comment ids are
**not** ordered by time: use a seen set. A missing item serves a page without the thread area (so does a signed-out view of an item with no comments).

**Steam notifications page** (`/profiles/<id>/notifications`, verified 2026-12-17, signed in): all data is in
`#application_config[data-notifications]` JSON → `.notifications[]` (~1030 kept), `notification_type` 3 = comment on a
subscribed thread; `JSON.parse(body_data)`: `type` "5" = Workshop item thread ("7" = other, 6 seen), `owner_steam_id`,
`forum_id` (= the item id: `/comment/PublishedFile_Public/render/<owner_steam_id>/<forum_id>/` works),
`last_post` (= that comment's time), `text`, `json_data.title`. **One notification per comment** (others' comments
only), so the hidden "+N" comments are all in the data: the page just shows the newest per thread. `text` is cut at
128 characters (370 of 1029 were). Verified by matching every comment of 2 threads to a notification by time.
**"+N" confirmed 2026-12-18 (Chrome):** a row showing "+1" had 2 notifications for its thread in the data (both
`read: 0`); top-level `unread_count` 8 = 8 notifications with `read: 0` (7 rows + 1 hidden). `read` is 0/1, `viewed` a
time. 3 of the 8 unread texts were cut at 128.
Thread comments: `[data-timestamp]` on each. User's wish (not built yet): alert when a new comment on a subscribed
thread contains "vita" anywhere, case-insensitive (replies to them, name often misspelt): built in v0.10.0 (see Rules).
`account_id` = the commenter's 32-bit id (no name in the data).
A one-off scan of 40 threads at 3 s spacing got 40/40 OK.

**No email alerts on Nexus (checked 2026-12-05, logged in):** `/settings/notifications` → "My Mods" has New comments,
New bug reports, New bug report replies (all on), but these are on-site bell notifications only; `/settings/emails` has
just "Receive promotional emails". Untested idea: the bell's own feed might replace crawling the mod tabs.

**Violentmonkey:** no documented toolbar badge API. `GM_openInTab` handle has `onclose`/`closed`, `onclose` is lost if the
opening page goes away. `@connect` is not in its docs.

**Menu shows red "undefined is not a function", command still works** (user report, not reproduced):
likely VM 2.50.1, not this script. The popup sends `Command` to every frame; a `@noframes` script is absent from a
subframe's `bridge.ids`, so its realm is undefined and `setupContentInvoker`'s `postViaBridge` (undefined when the
frame has only content-mode scripts) is called. The rejection also skips the popup auto-close. No error on
example.com (user). Fix in v0.2.0, not yet confirmed by the user (do not restore `@noframes`):
no `@noframes`, keep `@inject-into content`, and return at the top if `window !== window.top`.

## Next work (handoff 2026-12-18)
- Shipped this session: v0.5.0–v0.9.0 (Steam Workshop comments, URL list in Settings, rename to Comment Alert, auto-add
  new mods, 15 s Steam pace + 429 stop, no check while signed out of Steam). Tests: 25 pass. User is on ≥0.7.0 in LibreWolf.
- Unconfirmed in the user's browser: v0.8.0/v0.9.0 behaviour (pace, signed-out wait), v0.10.0/v0.11.0 mention alerts.
