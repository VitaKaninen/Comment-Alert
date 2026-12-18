// ==UserScript==
// @name        Comment Alert
// @namespace   https://github.com/VitaKaninen
// @version     0.11.0
// @author      VitaKaninen
// @description Once a day, checks your Nexus mods and Steam Workshop items for new comments and bug reports and alerts you.
// @match       *://steamcommunity.com/*
// @match       *://*.nexusmods.com/*
// @run-at      document-idle
// @inject-into content
// @grant       GM_setValue
// @grant       GM_getValue
// @grant       GM_deleteValue
// @grant       GM_addValueChangeListener
// @grant       GM_xmlhttpRequest
// @grant       GM_openInTab
// @grant       GM_registerMenuCommand
// @grant       GM_unregisterMenuCommand
// @connect     nexusmods.com
// @connect     www.nexusmods.com
// @connect     steamcommunity.com
// @connect     api.nexusmods.com
// @updateURL   https://raw.githubusercontent.com/VitaKaninen/Comment-Alert/main/Comment-Alert.user.js
// @downloadURL https://raw.githubusercontent.com/VitaKaninen/Comment-Alert/main/Comment-Alert.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Not @noframes: that makes Violentmonkey's menu throw on pages with iframes (CLAUDE.md).
    if (window !== window.top) return;

    // ==== us-log begin ====
    // Shared verbatim by Forum Stumbler and Hover Zoom. Edit HoverZoom/shared/us-log.js, then run
    // `node shared/sync-shared.js` from HoverZoom. The design is HoverZoom/docs/REQUEST-LOG.md.
    //
    // Records nothing but counts, timings and status codes. No URL, path, query or title ever
    // reaches it — the only identifying field is the hostname, and the export replaces that too.
    const usLog = (function () {
        const V = 1;
        const MAX_ROWS = 400;        // reads kept; the per-host summary outlives their eviction
        const MAX_EV = 12;           // limit events kept per read
        const PACE_MAX = 40;         // chars of the caller's pace label

        let store = null;            // { load(), save(str) } — the host script owns the key
        let max = MAX_ROWS, evMax = MAX_EV;
        let clock = () => Date.now();
        let on = true;
        const inst = Math.random().toString(36).slice(2, 7);
        const open = new Set();

        // The host script supplies storage and may override the caps; nothing here touches GM_*.
        function init(o) {
            o = o || {};
            if (o.load && o.save) store = { load: o.load, save: o.save };
            if (o.max) max = Math.max(10, o.max | 0);
            if (o.evMax) evMax = Math.max(1, o.evMax | 0);
            if (o.now) clock = o.now;
            if (o.on != null) on = !!o.on;
            return usLog;
        }

        const enable = (v) => { on = !!v; };
        const enabled = () => on && !!store;
        const blank = () => ({ v: V, hosts: {}, rows: [] });

        function read() {
            if (!store) return blank();
            try {
                const d = JSON.parse(store.load() || '');
                return (d && d.v === V && Array.isArray(d.rows) && d.hosts) ? d : blank();
            } catch (_) { return blank(); }
        }

        function write(d) {
            if (!store) return;
            try { store.save(JSON.stringify(d)); } catch (_) {}
        }

        // Codes and short labels only. Cut at the first / ? # so a URL handed in by mistake keeps none of its path.
        const clean = (s, n) => String(s == null ? '' : s).split(/[/?#]/)[0].replace(/[^\w .+-]/g, '').slice(0, n || 24);

        // The bare hostname, even from a whole URL — a path must never survive into the log.
        function hostName(h) {
            let s = String(h || '').toLowerCase().trim();
            const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/.exec(s);
            if (m) s = m[1];
            s = s.split(/[/?#]/)[0].replace(/^[^@]*@/, '');
            return s.replace(/[^a-z0-9.:-]/g, '').slice(0, 80);
        }

        // Seconds from a Retry-After header value, which is legally either a count or an HTTP date.
        function retryAfterSecs(v) {
            if (v == null || v === '') return null;
            const s = String(v).trim();
            if (/^\d+$/.test(s)) return Math.min(999999, parseInt(s, 10));
            const t = Date.parse(s);
            return isNaN(t) ? null : Math.max(0, Math.round((t - clock()) / 1000));
        }

        // Pull Retry-After out of the newline-delimited header blob both fetch paths produce.
        function retryAfterOf(headers) {
            const m = /^[ \t]*retry-after[ \t]*:[ \t]*(.*)$/im.exec(String(headers || ''));
            return m ? retryAfterSecs(m[1]) : null;
        }

        // One background read — a run of requests the caller is about to make at one pace.
        // Returns null when logging is off, so every call site is `const lg = usLog.start(...)`
        // followed by `lg && lg.something()`.
        function start(kind, opts) {
            if (!enabled()) return null;
            opts = opts || {};
            const row = {
                t: clock(), h: hostName(opts.host), i: inst, k: clean(kind, 12),
                p: clean(opts.pace, PACE_MAX), n: 0, ok: 0, pg: 0, ms: 0,
                sp: null, out: 'open', nr: opts.slowed ? 1 : 0, ev: []
            };
            const starts = [];
            let ended = false;

            // Each request stamps its own start, so the spacing the forum actually saw is
            // measured rather than assumed from the configured gap.
            function req() {
                starts.push(clock() - row.t);
                row.n++;
                let settled = false;
                return {
                    done(info) {
                        if (settled) return;
                        settled = true;
                        info = info || {};
                        const st = info.status | 0;
                        if (info.limited) {
                            if (row.ev.length < evMax) {
                                row.ev.push({
                                    a: row.n, s: st, w: clean(info.signal, 6) || 'hard',
                                    ra: info.retryAfter == null ? null : info.retryAfter | 0,
                                    dt: clock() - row.t
                                });
                            }
                        } else if (st >= 200 && st < 400) {
                            row.ok++;
                            if (info.topics > 0) row.pg++;
                        }
                    }
                };
            }

            function spacing() {
                if (starts.length < 2) return null;
                const gaps = [];
                for (let i = 1; i < starts.length; i++) gaps.push(starts[i] - starts[i - 1]);
                gaps.sort((a, b) => a - b);
                return [gaps[0], gaps[(gaps.length - 1) >> 1], gaps[gaps.length - 1]].map(x => Math.round(x));
            }

            // Append this read and update its host's running totals. The store is RE-READ here
            // rather than trusted from when the read began: another tab may have written since,
            // and this saves the whole list back.
            function end(outcome, bytes) {
                if (ended) return;
                if (bytes > 0) row.b = Math.round(bytes);
                ended = true;
                open.delete(handle);
                row.ms = clock() - row.t;
                row.sp = spacing();
                row.out = clean(outcome, 10) || 'done';
                const d = read();
                const hs = d.hosts[row.h] || (d.hosts[row.h] = { reads: 0, reqs: 0, limits: 0, first: row.t, last: 0 });
                row.since = hs.last ? row.t - hs.last : null;
                hs.reads++;
                hs.reqs += row.n;
                hs.limits += row.ev.length;
                hs.last = row.t + row.ms;
                d.rows.push(row);
                if (d.rows.length > max) d.rows.splice(0, d.rows.length - max);
                write(d);
            }

            const handle = { req, end };
            open.add(handle);
            return handle;
        }

        // A read the page never got to finish — a navigation or a refresh in the middle of it.
        // Exactly the case a per-read flush at the end would lose, and the one most worth having.
        function cutOpen() {
            for (const h of Array.from(open)) h.end('cut');
        }

        // A one-off worth a row of its own: a host demoted, or put back. Codes only, no prose.
        function note(kind, opts) {
            if (!enabled()) return;
            opts = opts || {};
            const d = read();
            const h = hostName(opts.host);
            const row = {
                t: clock(), h, i: inst, k: clean(kind, 12), p: clean(opts.pace, PACE_MAX),
                n: 0, ok: 0, pg: 0, ms: 0, sp: null, out: clean(opts.out, 10) || 'note', nr: 0, ev: []
            };
            if (opts.status || opts.signal || opts.retryAfter != null) {
                row.ev.push({
                    a: 0, s: opts.status | 0, w: clean(opts.signal, 6) || 'hard',
                    ra: opts.retryAfter == null ? null : opts.retryAfter | 0, dt: 0
                });
            }
            const hs = d.hosts[h] || (d.hosts[h] = { reads: 0, reqs: 0, limits: 0, first: row.t, last: 0 });
            if (row.ev.length) hs.limits++;
            d.rows.push(row);
            if (d.rows.length > max) d.rows.splice(0, d.rows.length - max);
            write(d);
        }

        // UTC always: a fingerprinting-resistant browser may report UTC as local time, so local would be ambiguous.
        const stamp = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
        const day = (ms) => stamp(ms).slice(0, 10);

        // Coarse but readable: the field exists to tell "an hour later" from "one minute later".
        function dur(ms) {
            if (ms == null) return '-';
            const s = Math.round(ms / 1000);
            if (s < 90) return s + 's';
            const m = Math.round(s / 60);
            if (m < 90) return m + 'm';
            const h = Math.round(m / 6) / 10;
            return (h < 48 ? h + 'h' : Math.round(h / 24) + 'd');
        }

        const secs = (ms) => (ms >= 10000 ? Math.round(ms / 1000) + 's' : (Math.round(ms / 100) / 10) + 's');

        function evText(ev) {
            return ev.map(e => '@' + e.a + ' ' + (e.s || '-') + ' ' + e.w
                + (e.ra == null ? '' : ' ra' + e.ra) + ' +' + secs(e.dt)).join('  ');
        }

        // One line per read, readable by eye and parseable by column. `anon` replaces each
        // hostname with siteN, numbered by first appearance, which is the only field that
        // identifies anything.
        function text(opts) {
            opts = opts || {};
            const d = read();
            const names = {};
            let next = 1;
            const nm = (h) => {
                if (!opts.anon) return h || '-';
                if (!names[h]) names[h] = 'site' + next++;
                return names[h];
            };
            for (const r of d.rows) nm(r.h);

            const limits = d.rows.reduce((n, r) => n + r.ev.length, 0);
            const out = [
                '# us-log v' + V + ' — ' + stamp(clock()) + ' — ' + d.rows.length + ' rows, ' + limits + ' limit events',
                '# No URL, path, query or page title is ever recorded.'
                + (opts.anon ? ' Hostnames are replaced with siteN.' : ' Hostnames are real in this copy.'),
                '# cols: when (UTC) | site | kind | pace | ok/req | pages | elapsed | spacing min/med/max'
                + ' | since prev read | slowed | outcome | bytes | limit events',
                ''
            ];
            const hosts = Object.keys(d.hosts).sort();
            for (const h of hosts) {
                const s = d.hosts[h];
                out.push('# ' + nm(h) + '  reads ' + s.reads + '  requests ' + s.reqs + '  limits ' + s.limits
                    + '  first ' + day(s.first) + '  last ' + (s.last ? day(s.last) : '-'));
            }
            out.push('');
            for (const r of d.rows) {
                out.push([
                    stamp(r.t), nm(r.h), r.k, r.p || '-',
                    r.ok + '/' + r.n, 'pg' + r.pg, secs(r.ms),
                    r.sp ? 'sp ' + r.sp.join('/') : 'sp -',
                    'prev ' + dur(r.since),
                    r.nr ? 'SLOWED' : '-',
                    r.out, r.b ? (r.b / 1048576).toFixed(1) + 'MB' : '-', evText(r.ev)
                ].join('  ').trimEnd());
            }
            return out.join('\n') + '\n';
        }

        const count = () => read().rows.length;
        // Rows kept, and limit events among them — enough for a settings line to say "it happened".
        function stats() {
            const d = read();
            return { rows: d.rows.length, limits: d.rows.reduce((n, r) => n + r.ev.length, 0) };
        }
        const clear = () => write(blank());
        // Only the last n reads kept; the per-host summary recounted from them (each host's last read time kept).
        function keep(n) {
            const d = read();
            d.rows = n > 0 ? d.rows.slice(-n) : [];
            const hosts = {};
            for (const r of d.rows) {
                const hs = hosts[r.h] || (hosts[r.h] = { reads: 0, reqs: 0, limits: 0, first: r.t, last: (d.hosts[r.h] || {}).last || 0 });
                hs.reads++;
                hs.reqs += r.n;
                hs.limits += r.ev.length;
                if (r.t < hs.first) hs.first = r.t;
            }
            d.hosts = hosts;
            write(d);
        }

        return { init, enable, enabled, start, cutOpen, note, text, count, stats, clear, keep,
            retryAfterOf, retryAfterSecs };
    })();
    // ==== us-log end ====

    // ---- constants
    const ME = 'vitakaninen';
    const SITE = 'https://www.nexusmods.com';
    const STEAM = 'https://steamcommunity.com';
    const WIDGETS = SITE + '/Core/Libs/Common/Widgets/';
    const NEXUS_API = 'https://api.nexusmods.com/v2/graphql';
    const MY_NEXUS_ID = '291742193';
    const MY_STEAM_ID = '76561198164083348';
    const DEFAULT_URLS = ['https://www.nexusmods.com/vein/mods/207'].concat([
        3656521665, 3651729781, 3651697413, 3629509583, 3626828086, 3615100092, 3564369362, 3540196958,
        3527623708, 3527617312, 3521383341, 3297737876
    ].map(id => STEAM + '/sharedfiles/filedetails/?id=' + id));
    const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
    const LOCK_MS = 90000;        // longer than one request can take
    const BEAT_MS = 3 * MIN;      // a challenge tab silent this long counts as closed
    const MAX_PAGES = 30;
    const MAX_DETAILS = 10;
    const MAX_OPENS = 2;          // challenge tabs per target per run
    const STEAM_PAGE = 50;
    const STEAM_GAP = 15000, NEXUS_GAP = 1500;   // ms between requests; must stay well under LOCK_MS
    const VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?';

    const K = {
        seen: 'nc_seen', deep: 'nc_deep', alerts: 'nc_alerts', lastOk: 'nc_lastOk', lastTry: 'nc_lastTry',
        failUntil: 'nc_failUntil', lock: 'nc_lock', run: 'nc_run', cf: 'nc_cf', names: 'nc_names',
        gen: 'nc_gen', report: 'nc_report', log: 'nc_log', urls: 'nc_urls', known: 'nc_known', owners: 'nc_owners',
        mentions: 'nc_mentions'
    };

    // ---- storage
    const get = (k, d) => { const v = GM_getValue(k); return v === undefined || v === null ? d : v; };
    const put = (k, v) => GM_setValue(k, v);
    const del = (k) => GM_deleteValue(k);
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const me = Math.random().toString(36).slice(2);

    usLog.init({ load: () => get(K.log, ''), save: (s) => put(K.log, s) });

    // Thrown when another tab took over or the state was reset mid-run.
    class Aborted extends Error {}
    class Blocked extends Error {}
    class Limited extends Error {}
    class SignedOut extends Error {}

    // ---- lock
    async function takeLock() {
        const l = get(K.lock);
        if (l && Date.now() - l.t < LOCK_MS) return false;
        put(K.lock, { id: me, t: Date.now() });
        await sleep(500 + Math.random() * 400);
        const now = get(K.lock);
        return !!now && now.id === me;
    }

    function keepLock(gen) {
        const l = get(K.lock);
        if (!l || l.id !== me || get(K.gen, 0) !== gen) throw new Aborted('interrupted');
        put(K.lock, { id: me, t: Date.now() });
    }

    function dropLock() {
        const l = get(K.lock);
        if (l && l.id === me) del(K.lock);
    }

    // ---- the mod list
    // A Nexus mod or Steam Workshop item from any of its page addresses; null for anything else.
    function parseMod(raw) {
        let u;
        try { u = new URL(String(raw).trim()); } catch (_) { return null; }
        const h = u.hostname.replace(/^www\./, '');
        let m;
        if (h === 'nexusmods.com' && (m = /^\/(?:games\/)?([^/]+)\/mods\/(\d+)/.exec(u.pathname))) return { site: 'nexus', game: m[1], id: +m[2] };
        const id = u.searchParams.get('id') || '';
        if (h === 'steamcommunity.com' && /^\/(sharedfiles|workshop)\/filedetails\/?$/.test(u.pathname) && /^\d+$/.test(id)) return { site: 'steam', id };
        return null;
    }

    const urls = () => get(K.urls, DEFAULT_URLS);
    const keyOf = (t) => t.mod.site === 'steam' ? 'steam/' + t.mod.id : t.mod.game + '/' + t.mod.id;
    const urlOf = (t) => t.mod.site === 'steam' ? STEAM + '/sharedfiles/filedetails/?id=' + t.mod.id
        : SITE + '/' + t.mod.game + '/mods/' + t.mod.id + '?tab=' + t.tab;
    const tabName = (tab) => ({ bugs: 'Bugs', posts: 'Posts', comments: 'Comments' })[tab];
    const nameOf = (mod) => get(K.names, {})[keyOf({ mod })] || (mod.site === 'steam' ? 'Workshop ' + mod.id : mod.game + ' ' + mod.id);

    function setName(mod, name) {
        const n = get(K.names, {});
        const k = keyOf({ mod });
        if (name && n[k] !== name) { n[k] = name; put(K.names, n); }
    }

    // The Steam id an item's comment thread hangs on; null forgets it.
    function setOwner(mod, owner) {
        const o = get(K.owners, {});
        const k = keyOf({ mod });
        if (owner) o[k] = owner; else delete o[k];
        put(K.owners, o);
    }

    // Every tab to read, Steam first (no Cloudflare there, so a Nexus block cannot hold it up).
    function targets(ctx) {
        const out = [], have = new Set();
        for (const u of urls()) {
            const mod = parseMod(u);
            if (!mod) { say(ctx, '⚠ Not a mod page, skipped: ' + u); continue; }
            for (const tab of mod.site === 'steam' ? ['comments'] : ['posts', 'bugs']) {
                const t = { mod, tab, opens: 0 };
                if (have.has(keyOf(t) + '/' + tab)) continue;
                have.add(keyOf(t) + '/' + tab);
                out.push(t);
            }
        }
        if (!out.length) say(ctx, 'No mods listed in Settings');
        return out.sort((a, b) => (a.mod.site === 'steam' ? 0 : 1) - (b.mod.site === 'steam' ? 0 : 1));
    }

    // ---- finding new mods
    const tabsOf = (mod) => mod.site === 'steam' ? ['comments'] : ['posts', 'bugs'];
    const num = (s) => parseInt(String(s).replace(/,/g, ''), 10);

    // Your Workshop items, from the signed-in "my workshop files" page.
    async function steamMine(ctx) {
        const out = [];
        for (let p = 1; p <= 20; p++) {
            const doc = (await send(ctx, { url: STEAM + '/my/myworkshopfiles/?numperpage=30&p=' + p })).doc;
            const box = doc.querySelector('.workshopBrowseItems');
            if (!box) throw new Error(p === 1 ? 'the page changed?' : 'page ' + p + ' unexpected');
            const items = box.querySelectorAll('.workshopItem');
            for (const it of items) {
                const a = it.querySelector('a[href*="filedetails/?id="]');
                const mod = a && parseMod(new URL(a.getAttribute('href'), STEAM).href);
                if (mod) out.push({ mod, url: STEAM + '/sharedfiles/filedetails/?id=' + mod.id, name: squash((it.querySelector('.workshopItemTitle') || {}).textContent) });
            }
            const m = /(\d[\d,]*)\s*-\s*(\d[\d,]*)\s+of\s+(\d[\d,]*)/.exec(squash((doc.querySelector('.workshopBrowsePagingInfo') || {}).textContent));
            if (!m || !items.length || num(m[2]) >= num(m[3])) break;
        }
        return out;
    }

    // Your published Nexus mods, from the public API (no Cloudflare there).
    async function nexusMine(ctx) {
        const out = [];
        for (let offset = 0; offset < 500; offset += 50) {
            const query = '{ mods(filter:{uploaderId:[{value:"' + MY_NEXUS_ID + '",op:EQUALS}]}, offset:' + offset
                + ', count:50){ totalCount nodes { modId name status game { domainName } } } }';
            const r = await send(ctx, { method: 'POST', url: NEXUS_API, json: true, data: JSON.stringify({ query }), headers: { 'Content-Type': 'application/json' } });
            const d = JSON.parse(r.text).data.mods;
            for (const n of d.nodes) {
                if (n.status !== 'published') continue;
                const mod = { site: 'nexus', game: n.game.domainName, id: n.modId };
                out.push({ mod, url: SITE + '/' + mod.game + '/mods/' + mod.id, name: n.name });
            }
            if (!d.nodes.length || offset + 50 >= d.totalCount) break;
        }
        return out;
    }

    // Adds mods not seen before to the list; one the user removed stays removed (`nc_known`).
    async function discover(ctx) {
        const found = [];
        for (const [what, f] of [['Steam Workshop items', steamMine], ['Nexus mods', nexusMine]]) {
            try { found.push(...await f(ctx)); } catch (e) {
                if (e instanceof Aborted || e instanceof SignedOut) throw e;
                say(ctx, '⚠ Could not list your ' + what + ' (' + e.message + ')');
            }
        }
        keepLock(ctx.gen);
        const known = get(K.known, null);
        const k = new Set(known || []);
        const list = urls().slice();
        const have = new Set(list.map(parseMod).filter(Boolean).map(mod => keyOf({ mod })));
        const seen = get(K.seen, {});
        let added = 0;
        for (const f of found) {
            const key = keyOf({ mod: f.mod });
            setName(f.mod, f.name);
            if (f.mod.site === 'steam' && !get(K.owners, {})[key]) setOwner(f.mod, MY_STEAM_ID);
            if (k.has(key)) continue;
            k.add(key);
            if (have.has(key)) continue;
            have.add(key);
            list.push(f.url);
            added++;
            if (known) seen[key] = Object.assign(...tabsOf(f.mod).map(tab => ({ [tab]: {} })), seen[key]);
            say(ctx, 'Added to the list: ' + (f.mod.site === 'steam' ? 'Steam' : 'Nexus') + ' – ' + (f.name || f.url));
        }
        put(K.known, Array.from(k));
        if (added) { put(K.urls, list); put(K.seen, seen); }
    }

    // ---- page recognition
    const squash = (s) => String(s || '').replace(/[\s ]+/g, ' ').trim();
    const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

    // True only when a Steam page says nobody is signed in: the classic pages' g_steamID, or the newer pages' loader data.
    const steamSignedOut = (doc) => Array.from(doc.scripts).some(s =>
        /\bg_steamID\s*=\s*false\b|"loaderData":\["\{\\"steamid\\":\\"0\\"/.test(s.textContent));

    // True when a document is Cloudflare's check rather than a Nexus page.
    function isChallengeDoc(doc) {
        if (doc.querySelector('.modtabs, #comment-container, #tab-modbugs')) return false;
        if (/^Just a moment/i.test(squash(doc.title))) return true;
        if (Array.from(doc.scripts).some(s => /_cf_chl_opt/.test(s.textContent))) return true;
        return /Performing security verification|Verifying you are human/i.test(doc.body ? doc.body.textContent.slice(0, 3000) : '');
    }

    const isChallenge = (r) => /^cf-mitigated:\s*challenge/im.test(r.headers) || isChallengeDoc(r.doc);

    // A mod tab's link and the count in it; null when the mod has that tab disabled.
    function navTab(doc, tab) {
        const a = doc.querySelector('.modtabs a[href*="tab=' + tab + '"]');
        if (!a) return null;
        const m = /([\d,.]+)\s*$/.exec(squash(a.textContent));
        return { count: m && /^[\d,.]+$/.test(m[1]) ? parseInt(m[1].replace(/\D/g, ''), 10) : null };
    }

    const hasNav = (doc) => !!doc.querySelector('.modtabs a');

    // Element text with line breaks kept as spaces.
    function textOf(el) {
        if (!el) return '';
        const c = el.cloneNode(true);
        c.querySelectorAll('script, style').forEach(e => e.remove());
        c.querySelectorAll('br').forEach(e => e.replaceWith(' '));
        return squash(c.textContent);
    }

    function lastPage(doc) {
        let n = 1;
        for (const a of doc.querySelectorAll('.pagination a[onclick]')) {
            const m = /'page',\s*'(\d+)'/.exec(a.getAttribute('onclick'));
            if (m) n = Math.max(n, +m[1]);
        }
        return n;
    }

    function currentPage(doc) {
        const s = doc.querySelector('.pagination .page-selected');
        return s ? parseInt(squash(s.textContent), 10) || 1 : 1;
    }

    // Every comment on a posts page, replies included.
    function parsePosts(doc) {
        const out = [];
        for (const li of doc.querySelectorAll('li.comment[id^="comment-"]')) {
            const m = /^comment-(\d+)$/.exec(li.id);
            if (!m) continue;
            const body = Array.from(li.children).find(c => c.classList.contains('comment-content'));
            out.push({
                id: m[1],
                who: squash((li.querySelector(':scope > .comment-head .comment-name a') || {}).textContent),
                text: textOf(body && body.querySelector('.comment-content-text'))
            });
        }
        const c = doc.querySelector('#comment-count');
        const n = c ? parseInt(c.getAttribute('data-comment-count'), 10) : NaN;
        return { items: out, count: isNaN(n) ? null : n, pages: lastPage(doc), page: currentPage(doc) };
    }

    // Every bug row on a bugs page. The table has no reporter names.
    function parseBugs(doc) {
        const out = [];
        for (const tr of doc.querySelectorAll('tr[data-issue-id]')) {
            const r = parseInt(squash((tr.querySelector('.table-bug-replies') || {}).textContent), 10);
            out.push({
                id: tr.getAttribute('data-issue-id'),
                title: textOf(tr.querySelector('a.issue-title')),
                replies: isNaN(r) ? 0 : r
            });
        }
        const st = doc.querySelector('#tab-modbugs select#status');
        return { items: out, pages: lastPage(doc), page: currentPage(doc), filtered: !!st && st.value !== '-1' && st.value !== '' };
    }

    // Steam comments from the thread's rendered HTML; `own` = the item's author.
    function parseSteam(doc, owner) {
        return Array.from(doc.querySelectorAll('.commentthread_comment[id^="comment_"]')).map(c => {
            const a = c.querySelector('.commentthread_author_link');
            const p = a && /\/profiles\/(\d+)\/?$/.exec(a.getAttribute('href') || '');
            return {
                id: c.id.slice(8),
                who: squash(a && a.textContent),
                own: !!c.querySelector('.commentthread_workshop_authorbadge') || (!!p && p[1] === owner),
                text: textOf(c.querySelector('.commentthread_comment_text'))
            };
        });
    }

    // The address behind a tab's own "page N" button, from the page's inline script.
    function pageUrl(doc, widget, n) {
        const s = Array.from(doc.scripts).map(x => x.textContent).find(t => t.includes("RH.id = '" + widget + "'"));
        if (!s) return null;
        const grab = (name) => {
            const m = new RegExp('RH\\.' + name + '\\s*=\\s*JSON\\.parse\\(("(?:[^"\\\\]|\\\\.)*")\\)').exec(s);
            try { return m ? JSON.parse(JSON.parse(m[1])) : {}; } catch (_) { return {}; }
        };
        const all = Object.assign({}, grab('in_items'), grab('out_items'), { page: n });
        const q = Object.keys(all).filter(k => all[k] !== '').map(k => k + ':' + encodeURIComponent(all[k])).join(',');
        return WIDGETS + widget + '?RH_' + widget + '=' + q;
    }

    // ---- requests
    function request(opts) {
        return new Promise((res, rej) => {
            GM_xmlhttpRequest({
                method: opts.method || 'GET', url: opts.url, data: opts.data, headers: opts.headers || {},
                timeout: 30000,
                onload: (r) => res({ status: r.status, text: r.responseText || '', headers: r.responseHeaders || '' }),
                onerror: () => rej(new Error('network error')),
                ontimeout: () => rej(new Error('timed out'))
            });
        });
    }

    const lastReq = {};

    // One logged request, paced, with the lock kept alive; throws Blocked on a Cloudflare check.
    async function send(ctx, opts) {
        keepLock(ctx.gen);
        const steam = opts.url.startsWith(STEAM);
        if (steam && ctx.limited) throw new Limited('Steam rate limit');
        const gap = steam ? STEAM_GAP : NEXUS_GAP;
        const wait = (lastReq[gap] || 0) + gap - Date.now();
        if (wait > 0) await sleep(wait);
        keepLock(ctx.gen);
        lastReq[gap] = Date.now();
        const lg = usLog.start('check', { host: opts.url, pace: 'v' + VERSION + ' g' + gap });
        const q = lg && lg.req();
        let out = 'error';
        try {
            const r = await request(opts);
            r.doc = opts.json ? null : parse(r.text);
            const blocked = opts.json
                ? /^cf-mitigated:\s*challenge/im.test(r.headers) || /<title>Just a moment/i.test(r.text)
                : isChallenge(r);
            if (q) q.done({ status: r.status, limited: blocked || r.status === 429, signal: blocked ? 'soft' : 'hard', retryAfter: usLog.retryAfterOf(r.headers) });
            out = blocked || r.status === 429 ? 'limited' : 'done';
            if (blocked) throw new Blocked('Cloudflare check');
            if (steam && r.status === 429) { ctx.limited = true; throw new Limited('Steam rate limit'); }
            if (r.status !== 200) throw new Error('HTTP ' + r.status);
            if (steam && r.doc && steamSignedOut(r.doc)) throw new SignedOut('not signed in to Steam');
            return r;
        } finally {
            if (lg) lg.end(out);
            if (get(K.gen, 0) !== ctx.gen) throw new Aborted('reset');
        }
    }

    // ---- state
    function seenOf(t) {
        const s = get(K.seen, {})[keyOf(t)];
        return (s && s[t.tab]) || {};
    }

    // A tab never read before: its existing items are taken as seen, without alerts.
    const firstTime = (t) => { const s = get(K.seen, {})[keyOf(t)]; return !s || !s[t.tab]; };

    // Alerts are queued before items are marked seen, so a crash between repeats an alert rather than losing it.
    function commit(ctx, t, seen, alerts, first) {
        keepLock(ctx.gen);
        if (first) alerts = [];
        if (alerts.length) addAlerts(alerts);
        const all = get(K.seen, {});
        const k = keyOf(t);
        all[k] = Object.assign({}, all[k], { [t.tab]: seen });
        put(K.seen, all);
        const n = Object.keys(seen).length;
        say(ctx, label(t) + ': ' + (first ? 'first check, ' + n + ' existing marked seen' : n + ' known, ' + alerts.length + ' new'));
    }

    function addAlerts(list) {
        const cur = get(K.alerts, []);
        const have = new Set(cur.map(a => a.k));
        put(K.alerts, cur.concat(list.filter(a => !have.has(a.k)).map(a => Object.assign({ t: Date.now() }, a))));
    }

    const isDeep = (t) => !!get(K.deep, {})[keyOf(t) + '/' + t.tab];

    function setDeep(t, on) {
        const d = get(K.deep, {});
        const k = keyOf(t) + '/' + t.tab;
        if (on) d[k] = 1; else delete d[k];
        put(K.deep, d);
    }

    function say(ctx, line) { ctx.lines.push(line); }

    // A problem: marks the report's menu item.
    function warn(ctx, t, what) { say(ctx, '⚠ ' + label(t) + ': ' + what); }

    const label = (t) => nameOf(t.mod) + ' / ' + tabName(t.tab);
    const snip = (s) => { const x = squash(s); return x.length > 140 ? x.slice(0, 140) + '…' : x; };
    const isMe = (who) => squash(who).toLowerCase() === ME;
    const alertOf = (t, id, who, text) => ({ k: keyOf(t) + '/' + t.tab + '/' + id, mod: nameOf(t.mod), tab: tabName(t.tab), who, text: snip(text), url: urlOf(t) });

    // ---- reading one Nexus tab
    // Walks pages until one holds nothing new; an interrupted walk is resumed in full next time.
    async function walk(ctx, t, first, parser, widget, isNew) {
        const pages = [first.parsed];
        const deep = isDeep(t);
        const total = first.parsed.pages;
        let complete = true;
        for (let n = 2; n <= total; n++) {
            if (!deep && !pages[pages.length - 1].items.some(isNew)) break;
            if (n > MAX_PAGES) { warn(ctx, t, 'only the first ' + MAX_PAGES + ' of ' + total + ' pages were read'); break; }
            try {
                const url = pageUrl(first.doc, widget, n);
                if (!url) throw new Error('page address not found');
                const p = parser((await send(ctx, { url, headers: { 'X-Requested-With': 'XMLHttpRequest' } })).doc);
                if (!p.items.length || p.page !== n) throw new Error('unexpected content');
                pages.push(p);
            } catch (e) {
                if (e instanceof Aborted) throw e;
                complete = false;
                warn(ctx, t, 'page ' + n + ' of ' + total + ' could not be read (' + e.message + '); will retry next check');
                break;
            }
        }
        setDeep(t, !complete);
        const by = new Map();
        for (const p of pages) for (const i of p.items) by.set(i.id, i);
        return { items: Array.from(by.values()), all: complete && pages.length === total };
    }

    function nexusName(t, doc) {
        const h = doc.querySelector('#pagetitle h1') || doc.querySelector('meta[property="og:title"]');
        if (h) setName(t.mod, squash(h.content || h.textContent));
    }

    async function readPosts(ctx, t, doc) {
        nexusName(t, doc);
        const nav = navTab(doc, 'posts');
        const parsed = parsePosts(doc);
        if (!parsed.items.length) {
            if (hasNav(doc) && !nav) { say(ctx, label(t) + ': tab is disabled'); return; }
            const n = parsed.count != null ? parsed.count : nav && nav.count;
            if (n !== 0) throw new Error('no comments recognised (layout changed?)');
        }
        const first = firstTime(t);
        const seen = Object.assign({}, seenOf(t));
        const got = await walk(ctx, t, { doc, parsed }, parsePosts, 'CommentContainer', i => !seen[i.id]);
        const alerts = [];
        for (const i of got.items) {
            if (seen[i.id]) continue;
            seen[i.id] = 1;
            if (!isMe(i.who)) alerts.push(alertOf(t, i.id, i.who, i.text));
        }
        commit(ctx, t, seen, alerts, first);
        if (got.all && parsed.count != null && got.items.length !== parsed.count) {
            warn(ctx, t, 'Nexus says ' + parsed.count + ' comments but ' + got.items.length + ' were recognised');
        }
        const bugs = navTab(doc, 'bugs');
        if (hasNav(doc)) ctx.bugs[keyOf(t)] = bugs ? bugs.count : 0;
    }

    // Names and text inside one bug; null when Nexus would not say.
    async function bugDetail(ctx, id) {
        if (ctx.noDetail || ctx.details >= MAX_DETAILS) return null;
        ctx.details++;
        try {
            const r = await send(ctx, {
                method: 'POST', url: WIDGETS + 'ModBugReplyList', data: 'issue_id=' + encodeURIComponent(id),
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }
            });
            let links = r.doc.querySelectorAll('.comment-name a');
            if (!links.length) links = r.doc.querySelectorAll('a[href*="/profile/"], a[href*="/users/"]');
            const names = Array.from(new Set(Array.from(links).map(a => squash(a.textContent)).filter(Boolean)));
            return { names, text: textOf(r.doc.querySelector('.comment-content-text')) };
        } catch (e) {
            if (e instanceof Aborted) throw e;
            ctx.noDetail = true;
            say(ctx, 'Bug details: not available (' + e.message + ')');
            return null;
        }
    }

    async function readBugs(ctx, t, doc) {
        nexusName(t, doc);
        const nav = navTab(doc, 'bugs');
        if (hasNav(doc) && !nav) { say(ctx, label(t) + ': tab is disabled'); return; }
        if (!doc.querySelector('#tab-modbugs')) throw new Error('bug list not found (layout changed?)');
        const parsed = parseBugs(doc);
        if (parsed.filtered) throw new Error('the bug list on that page is filtered');
        if (!parsed.items.length && !/No issues reported/i.test(doc.querySelector('#tab-modbugs').textContent) && !(nav && nav.count === 0)) {
            throw new Error('no bugs recognised (layout changed?)');
        }
        const first = firstTime(t);
        const seen = Object.assign({}, seenOf(t));
        const changed = (i) => !(i.id in seen) || i.replies > seen[i.id];
        const got = await walk(ctx, t, { doc, parsed }, parseBugs, 'ModBugsTab', changed);
        const alerts = [];
        for (const i of got.items) {
            if (first || !changed(i)) { seen[i.id] = i.replies; continue; }
            const fresh = !(i.id in seen);
            const d = await bugDetail(ctx, i.id);
            const names = (d && d.names) || [];
            seen[i.id] = i.replies;
            if (names.length && names.every(isMe)) continue;
            alerts.push(alertOf(t, i.id + '/' + i.replies,
                fresh ? names[0] || '' : names.length ? 'New reply (thread: ' + names.join(', ') + ')' : 'New reply',
                i.title + (fresh && d && d.text ? ': ' + d.text : '')));
        }
        commit(ctx, t, seen, alerts, first);
    }

    // ---- reading one Steam item
    // The thread's owner, from the item page (which also gives the title).
    async function steamOwner(ctx, t) {
        const page = (await send(ctx, { url: urlOf(t) })).doc;
        const area = page.querySelector('.commentthread_area[id^="commentthread_PublishedFile_Public_"]');
        const m = area && /_Public_(\d+)_\d+_area$/.exec(area.id);
        if (!m) throw new Error('comment thread not found (item hidden or removed, or layout changed?)');
        setName(t.mod, squash((page.querySelector('.workshopItemTitle') || {}).textContent));
        setOwner(t.mod, m[1]);
        return m[1];
    }

    // Comments come 50 at a time as JSON, newest first. The item page is read only when the owner is not known yet.
    async function readSteam(ctx, t) {
        const cached = get(K.owners, {})[keyOf(t)];
        const owner = cached || await steamOwner(ctx, t);
        const first = firstTime(t);
        const seen = Object.assign({}, seenOf(t));
        const deep = isDeep(t);
        const by = new Map();
        let complete = true, end = false, total = 0;
        for (let start = 0; ; start += STEAM_PAGE) {
            let items;
            try {
                const r = await send(ctx, {
                    method: 'POST', url: STEAM + '/comment/PublishedFile_Public/render/' + owner + '/' + t.mod.id + '/', json: true,
                    data: 'start=' + start + '&count=' + STEAM_PAGE,
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }
                });
                const j = JSON.parse(r.text);
                if (cached && start === 0 && j && j.success === false) {
                    setOwner(t.mod, null);
                    return readSteam(ctx, t);
                }
                if (!j || !j.success || typeof j.comments_html !== 'string' || typeof j.total_count !== 'number') throw new Error('unexpected reply');
                total = j.total_count;
                items = parseSteam(parse(j.comments_html), owner);
                if (!items.length && start < total) throw new Error('no comments recognised (layout changed?)');
            } catch (e) {
                if (e instanceof Aborted || start === 0) throw e;
                complete = false;
                warn(ctx, t, 'comments ' + (start + 1) + ' onward could not be read (' + e.message + '); will retry next check');
                break;
            }
            for (const i of items) by.set(i.id, i);
            if (start + STEAM_PAGE >= total) { end = true; break; }
            if (!deep && !items.some(i => !seen[i.id])) break;
            if (start + STEAM_PAGE >= MAX_PAGES * STEAM_PAGE) { warn(ctx, t, 'only the newest ' + (MAX_PAGES * STEAM_PAGE) + ' of ' + total + ' comments were read'); break; }
        }
        setDeep(t, !complete);
        const alerts = [];
        for (const i of by.values()) {
            if (seen[i.id]) continue;
            seen[i.id] = 1;
            if (!i.own) alerts.push(alertOf(t, i.id, i.who, i.text));
        }
        commit(ctx, t, seen, alerts, first);
        if (end && by.size !== total) warn(ctx, t, 'Steam says ' + total + ' comments but ' + by.size + ' were recognised');
    }

    // ---- mentions in Steam threads you follow
    // New comments (after `since`; with no `since`, the unread ones) naming you in others' threads; text cut at 128.
    function mentionsIn(list, since) {
        const out = [];
        let top = since || 0;
        for (const n of list) {
            if (n.notification_type !== 3) continue;
            top = Math.max(top, n.timestamp || 0);
            if (since == null ? n.read : !(n.timestamp > since)) continue;
            let b;
            try { b = JSON.parse(n.body_data); } catch (_) { continue; }
            if (!b || b.owner_steam_id === MY_STEAM_ID || !/vita/i.test(b.text || '')) continue;
            let j = b.json_data || {};
            if (typeof j === 'string') try { j = JSON.parse(j); } catch (_) { j = {}; }
            out.push({
                k: 'mention/' + n.notification_id, mod: squash(j.title || b.title) || 'Steam thread', tab: 'Mention', who: '', text: snip(b.text),
                url: b.type === '5' ? STEAM + '/sharedfiles/filedetails/?id=' + b.forum_id : STEAM + '/profiles/' + MY_STEAM_ID + '/notifications'
            });
        }
        return { alerts: out, top };
    }

    // Queues the mentions in a notifications page's data and moves the starting point; returns how many.
    function takeMentions(doc) {
        const cfg = doc.querySelector('#application_config');
        let list;
        try { list = JSON.parse(cfg.getAttribute('data-notifications')).notifications; } catch (_) { list = null; }
        if (!Array.isArray(list)) throw new Error('notifications not found (layout changed?)');
        const got = mentionsIn(list, get(K.mentions, null));
        if (got.alerts.length) addAlerts(got.alerts);
        put(K.mentions, Math.max(got.top, get(K.mentions, 0)));
        return got.alerts.length;
    }

    async function readMentions(ctx) {
        const doc = (await send(ctx, { url: STEAM + '/profiles/' + MY_STEAM_ID + '/notifications' })).doc;
        keepLock(ctx.gen);
        say(ctx, 'Steam mentions: ' + takeMentions(doc) + ' new');
    }

    // On the notifications page the user opened: checks what is on screen at once, no request.
    function liveMentions() {
        if (location.hostname !== 'steamcommunity.com' || !/\/notifications\/?$/.test(location.pathname) || signedOutHere()) return;
        try { takeMentions(document); } catch (e) { toast('Comment Alert: ' + e.message); }
    }

    // ---- Cloudflare
    const cfFresh = () => { const c = get(K.cf); return !!c && Date.now() - c.beat < BEAT_MS; };
    const cfCooling = () => { const c = get(K.cf); return !!c && (cfFresh() || Date.now() < c.opened + HOUR); };

    function openChallenge(t) {
        const url = urlOf(t);
        put(K.cf, { url, opened: Date.now(), beat: Date.now() });
        const tab = GM_openInTab(url, { active: true });
        if (tab) tab.onclose = () => {
            const c = get(K.cf);
            if (c && c.url === url) put(K.cf, Object.assign({}, c, { beat: 0 }));
        };
    }

    // Runs on the check page itself: tells every other tab it is still open.
    function heartbeat() {
        const beat = () => {
            const c = get(K.cf);
            if (!c || new URL(c.url).pathname !== location.pathname || !isChallengeDoc(document)) return;
            put(K.cf, Object.assign({}, c, { beat: Date.now() }));
            setTimeout(beat, 15000);
        };
        beat();
    }

    // ---- the check
    // True when this tab is the given page, whatever else its address carries.
    function isPage(url) {
        const u = new URL(url);
        const here = new URLSearchParams(location.search);
        return location.hostname === u.hostname && location.pathname === u.pathname
            && here.get('tab') === u.searchParams.get('tab') && here.get('id') === u.searchParams.get('id');
    }

    const matchesHere = (t) => t.mod.site === 'nexus' && isPage(urlOf(t));

    // Reads every remaining tab; opts.live lets the loaded Nexus page stand in for its own request.
    async function runCheck(opts) {
        if (!await takeLock()) return 'busy';
        const ctx = { gen: get(K.gen, 0), lines: [], bugs: {}, details: 0, noDetail: false, limited: false };
        let status = 'ok';
        put(K.lastTry, Date.now());
        try {
            let run = get(K.run);
            if (!run || (opts.manual && !opts.live) || Date.now() - run.started > DAY) {
                await discover(ctx);
                run = { started: Date.now(), todo: targets(ctx), bugs: {}, lines: [] };
            }
            ctx.lines = (run.lines || []).concat(ctx.lines);
            ctx.bugs = run.bugs || {};
            const saveRun = () => { keepLock(ctx.gen); run.bugs = ctx.bugs; run.lines = ctx.lines; put(K.run, run); };
            saveRun();

            if (!run.noted) {
                try { await readMentions(ctx); } catch (e) {
                    if (e instanceof Aborted || e instanceof SignedOut) throw e;
                    say(ctx, '⚠ Steam mentions: could not be read (' + e.message + ')');
                }
                run.noted = true;
                saveRun();
            }

            const order = run.todo.slice();
            if (opts.live) order.sort((a, b) => matchesHere(b) - matchesHere(a));
            let blocked = null, failed = false;
            for (const t of order) {
                const live = opts.live && matchesHere(t) && !isChallengeDoc(document);
                if (ctx.limited && t.mod.site === 'steam') { failed = true; continue; }
                try {
                    if (t.mod.site === 'steam') {
                        await readSteam(ctx, t);
                    } else if (t.tab === 'bugs' && !live && ctx.bugs[keyOf(t)] === 0) {
                        say(ctx, label(t) + ': 0 bugs listed, no request needed');
                    } else {
                        const doc = live ? document : (await send(ctx, { url: urlOf(t) })).doc;
                        if (live) say(ctx, label(t) + ': reading the loaded page');
                        if (live && currentPage(doc) !== 1) throw new Error('the loaded page is not on page 1');
                        await (t.tab === 'posts' ? readPosts : readBugs)(ctx, t, doc);
                    }
                    run.todo = run.todo.filter(x => x !== t);
                    saveRun();
                } catch (e) {
                    if (e instanceof Aborted || e instanceof SignedOut) throw e;
                    if (e instanceof Blocked) {
                        say(ctx, label(t) + ': background request blocked by Cloudflare');
                        blocked = t;
                        break;
                    }
                    failed = true;
                    if (e instanceof Limited) {
                        say(ctx, '⚠ Steam is rate limiting; the remaining Steam items will be read in an hour');
                        continue;
                    }
                    const why = 'could not be read (' + e.message + ')';
                    if (/^(network error|timed out)$/.test(e.message)) say(ctx, label(t) + ': ' + why);
                    else warn(ctx, t, why);
                }
            }

            if (blocked && blocked.opens < MAX_OPENS) {
                blocked.opens++;
                status = 'blocked';
                saveRun();
                openChallenge(blocked);
            } else if (blocked || failed) {
                status = 'failed';
                for (const t of run.todo) t.opens = 0;
                saveRun();
                put(K.failUntil, Date.now() + HOUR);
                if (blocked) warn(ctx, blocked, 'still blocked by Cloudflare; will try again in an hour');
            } else {
                keepLock(ctx.gen);
                del(K.run);
                del(K.failUntil);
                put(K.lastOk, Date.now());
            }
        } catch (e) {
            status = e instanceof Aborted ? 'aborted' : e instanceof SignedOut ? 'signedout' : 'failed';
            say(ctx, 'Stopped: ' + e.message + (status === 'signedout' ? '; will check once you are' : ''));
            if (status === 'failed') put(K.failUntil, Date.now() + HOUR);
        } finally {
            if (status !== 'aborted') put(K.report, { t: Date.now(), status, lines: ctx.lines });
            dropLock();
            render();
        }
        return status;
    }

    // ---- UI helpers
    function el(tag, css, text) {
        const e = document.createElement(tag);
        e.style.cssText = css;
        if (text != null) e.textContent = text;
        return e;
    }

    const FONT = 'font:13px/1.4 system-ui,sans-serif;';
    const BTN = FONT + 'background:#45475a;color:#cdd6f4;border:0;border-radius:4px;padding:3px 9px;cursor:pointer;';
    const BOX = FONT + 'background:#1e1e2e;color:#cdd6f4;border:1px solid #89b4fa;border-radius:8px;box-shadow:0 4px 18px #0009;';
    const VER = () => el('div', 'color:#6c7086;font-size:11px;text-align:right;', 'v' + VERSION);
    let bannerHost = null, panelHost = null;

    function mount(css) {
        const host = el('div', 'all:initial;position:fixed;z-index:2147483647;' + css);
        const root = host.attachShadow({ mode: 'closed' });
        document.documentElement.appendChild(host);
        return { host, root };
    }

    // ---- alerts banner
    function dismiss(list) {
        const gone = new Set(list.map(a => a.k));
        put(K.alerts, get(K.alerts, []).filter(a => !gone.has(a.k)));
        render();
    }

    // Redraws the banner from the stored queue; it stays on every page until dismissed.
    function render() {
        buildMenu();
        if (!isHtml) return;
        const list = get(K.alerts, []);
        if (bannerHost) { bannerHost.remove(); bannerHost = null; }
        if (!list.length || isChallengeHere()) return;
        const { host, root } = mount('top:12px;right:12px;width:min(400px,calc(100vw - 24px));');
        bannerHost = host;
        const box = el('div', BOX + 'max-height:70vh;display:flex;flex-direction:column;overflow:hidden;text-align:left;');
        const head = el('div', 'display:flex;align-items:center;gap:8px;padding:8px 10px;background:#313244;');
        head.appendChild(el('b', 'flex:1;color:#89b4fa;', 'Mod comments: ' + list.length + (list.length === 1 ? ' alert' : ' alerts')));
        const all = el('button', BTN, 'Dismiss all');
        all.addEventListener('click', () => dismiss(list));
        head.appendChild(all);
        box.appendChild(head);
        const body = el('div', 'overflow:auto;');
        for (const a of list) {
            const row = el('div', 'display:flex;gap:8px;padding:8px 10px;border-top:1px solid #313244;');
            const here = isPage(a.url);
            const main = el('div', 'flex:1;min-width:0;overflow-wrap:anywhere;' + (here ? '' : 'cursor:pointer;'));
            main.appendChild(el('div', 'font-weight:600;color:#a6e3a1;', a.mod + ' – ' + a.tab));
            if (a.who) main.appendChild(el('div', 'color:#89b4fa;', a.who));
            main.appendChild(el('div', '', a.text));
            if (!here) main.addEventListener('click', () => GM_openInTab(a.url, { active: true }));
            const x = el('button', BTN + 'align-self:flex-start;', '×');
            x.addEventListener('click', () => dismiss([a]));
            row.append(main, x);
            body.appendChild(row);
        }
        box.appendChild(body);
        root.appendChild(box);
    }

    function toast(text) {
        if (!isHtml) return;
        const { host, root } = mount('bottom:24px;left:50%;transform:translateX(-50%);');
        root.appendChild(el('div', BOX + 'padding:10px 16px;', text));
        setTimeout(() => host.remove(), 3000);
    }

    // ---- panels
    function panel(css) {
        if (panelHost) panelHost.remove();
        const { host, root } = mount(css);
        panelHost = host;
        const box = el('div', BOX + 'padding:12px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;');
        root.appendChild(box);
        const close = () => { host.remove(); if (panelHost === host) panelHost = null; };
        return { box, close };
    }

    // The last check's outcome and the request log, selectable for copying.
    function showReport() {
        const { box, close } = panel('inset:8vh 10vw;');
        box.style.height = '100%';
        const ta = el('textarea', 'flex:1;background:#313244;color:#cdd6f4;border:0;border-radius:4px;padding:8px;font:12px/1.5 monospace;resize:none;');
        ta.readOnly = true;
        const r = get(K.report);
        const ok = get(K.lastOk, 0);
        ta.value = 'Last complete check: ' + (ok ? new Date(ok).toISOString() : 'never') + '\n'
            + (r ? 'Last run: ' + new Date(r.t).toISOString() + '  ' + r.status + '\n\n' + r.lines.join('\n') : 'No run yet') + '\n\n' + usLog.text();
        const b = el('button', BTN + 'align-self:flex-start;', 'Close');
        b.addEventListener('click', close);
        box.append(ta, b, VER());
    }

    // The list of mod pages to check: one row each, add by address or "this page", or edit as text.
    function showSettings() {
        const { box, close } = panel('top:8vh;left:50%;transform:translateX(-50%);width:min(680px,calc(100vw - 24px));max-height:84vh;display:flex;');
        box.style.cssText += 'width:100%;';
        const list = urls().slice();
        const save = () => put(K.urls, list.slice());
        box.appendChild(el('b', 'color:#89b4fa;font-size:15px;', 'Comment Alert – mods to watch'));
        box.appendChild(el('div', 'color:#a6adc8;', 'Nexus mod pages (Posts and Bugs are checked) and Steam Workshop items (comments). Checked once a day from Steam or Nexus pages.'));

        const addRow = el('div', 'display:flex;gap:6px;');
        const input = el('input', FONT + 'flex:1;background:#313244;color:#cdd6f4;border:1px solid #45475a;border-radius:4px;padding:4px 8px;');
        input.placeholder = 'https://steamcommunity.com/sharedfiles/filedetails/?id=…';
        input.spellcheck = false;
        const addBtn = el('button', BTN, 'Add');
        addRow.append(input, addBtn);
        const hereMod = parseMod(location.href);
        let hereBtn = null;
        if (hereMod) { hereBtn = el('button', BTN, 'Add this page'); addRow.appendChild(hereBtn); }

        const entries = el('div', 'overflow:auto;min-height:60px;border:1px solid #313244;border-radius:4px;');
        const ta = el('textarea', 'display:none;min-height:240px;background:#313244;color:#cdd6f4;border:0;border-radius:4px;padding:8px;font:12px/1.5 monospace;resize:vertical;');
        ta.spellcheck = false;

        const has = (mod) => list.some(u => { const m = parseMod(u); return m && keyOf({ mod: m }) === keyOf({ mod }); });
        function draw() {
            entries.replaceChildren();
            if (!list.length) entries.appendChild(el('div', 'padding:8px;color:#6c7086;', 'No mods listed – nothing will be checked.'));
            for (const u of list) {
                const mod = parseMod(u);
                const r = el('div', 'display:flex;align-items:center;gap:8px;padding:4px 8px;border-top:1px solid #313244;');
                const t = el('div', 'flex:1;min-width:0;overflow-wrap:anywhere;');
                t.appendChild(el('div', mod ? 'color:#a6e3a1;' : 'color:#f38ba8;', mod ? (mod.site === 'steam' ? 'Steam: ' : 'Nexus: ') + nameOf(mod) : 'Not a mod page – will be skipped'));
                t.appendChild(el('div', 'color:#6c7086;font-size:11px;', u));
                const x = el('button', BTN, '✕');
                x.addEventListener('click', () => { list.splice(list.indexOf(u), 1); save(); draw(); });
                r.append(t, x);
                entries.appendChild(r);
            }
            if (hereBtn) hereBtn.disabled = has(hereMod);
        }
        function add(raw) {
            const v = String(raw || '').trim();
            if (!v) return;
            const mod = parseMod(v);
            if (mod && has(mod)) return toast('Already in the list');
            if (!list.includes(v)) { list.push(v); save(); }
            input.value = '';
            draw();
        }
        addBtn.addEventListener('click', () => add(input.value));
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(input.value); } });
        if (hereBtn) hereBtn.addEventListener('click', () => add(location.href.replace(/#.*$/, '')));

        const edit = el('button', BTN, 'Edit as text');
        // Keeps the textarea's blur from committing before this click toggles.
        edit.addEventListener('mousedown', (e) => e.preventDefault());
        function commitText() {
            if (ta.style.display === 'none') return;
            const next = Array.from(new Set(ta.value.split('\n').map(s => s.trim()).filter(Boolean)));
            list.length = 0;
            list.push(...next);
            save();
            ta.style.display = 'none';
            entries.style.display = addRow.style.display = '';
            edit.textContent = 'Edit as text';
            draw();
        }
        edit.addEventListener('click', () => {
            if (ta.style.display !== 'none') return commitText();
            ta.value = list.join('\n');
            ta.style.display = 'block';
            entries.style.display = addRow.style.display = 'none';
            edit.textContent = 'Done';
            ta.focus();
        });
        ta.addEventListener('blur', commitText);

        const btns = el('div', 'display:flex;gap:6px;');
        const closeBtn = el('button', BTN, 'Close');
        closeBtn.addEventListener('click', () => { commitText(); close(); });
        btns.append(edit, closeBtn);
        box.append(addRow, entries, ta, btns, VER());
        draw();
    }

    // ---- menu
    const SAID = {
        ok: 'Mod check finished', signedout: 'Sign in to Steam first, then check again', busy: 'A mod check is already running', aborted: 'Mod check interrupted',
        failed: 'Mod check incomplete – see Show last report', blocked: 'Cloudflare check opened – complete it there'
    };

    async function checkNow() {
        if (cfFresh()) return toast('A Cloudflare tab is already open – complete it there');
        if (signedOutHere()) return toast(SAID.signedout);
        toast('Checking mods… this takes a few minutes');
        toast(SAID[await runCheck({ manual: true })]);
    }

    function resetState() {
        if (!confirm('Comment Alert: forget all seen comments and alerts? The mod list is kept. The next check takes every existing comment as seen.')) return;
        put(K.gen, get(K.gen, 0) + 1);
        for (const k of ['seen', 'deep', 'alerts', 'lastOk', 'lastTry', 'failUntil', 'lock', 'run', 'cf', 'names', 'owners', 'report', 'mentions']) del(K[k]);
        render();
        toast('Saved state cleared');
    }

    let menuIds = [], menuSig = '';

    // Rebuilt only when a label changed.
    function buildMenu() {
        const r = get(K.report);
        const bad = !!r && (r.status === 'failed' || r.lines.some(l => l.startsWith('⚠')));
        const sig = String(bad);
        if (sig === menuSig) return;
        menuSig = sig;
        for (const id of menuIds) GM_unregisterMenuCommand(id);
        menuIds = [
            GM_registerMenuCommand('Check now', checkNow),
            GM_registerMenuCommand('Settings', showSettings),
            GM_registerMenuCommand((bad ? '⚠ ' : '') + 'Show last report', showReport),
            GM_registerMenuCommand('Reset saved state', resetState)
        ];
    }

    // ---- start
    const isHtml = document.documentElement instanceof HTMLElement && !!document.body;
    const onNexus = /(^|\.)nexusmods\.com$/.test(location.hostname);
    const signedOutHere = () => location.hostname === 'steamcommunity.com' && steamSignedOut(document);
    const isChallengeHere = () => onNexus && isChallengeDoc(document);

    const due = () => Date.now() - get(K.lastOk, 0) > DAY;

    async function start() {
        if (isChallengeHere()) { heartbeat(); buildMenu(); return; }
        if (get('nc_mods') !== undefined) del('nc_mods');
        const old = get(K.alerts, []);
        if (old.some(a => a.warn)) put(K.alerts, old.filter(a => !a.warn));
        liveMentions();
        render();
        GM_addValueChangeListener(K.report, (n, a, b, remote) => { if (remote) buildMenu(); });
        GM_addValueChangeListener(K.alerts, (n, a, b, remote) => { if (remote) render(); });

        const run = get(K.run);
        const cf = get(K.cf);
        if (onNexus && run && location.hostname === 'www.nexusmods.com') {
            const here = run.todo.some(matchesHere);
            if (cf) del(K.cf);
            if (here || cf) {
                for (let i = 0; i < 10; i++) {
                    if (await runCheck({ live: true }) !== 'busy') return;
                    await sleep(2000);
                }
                return;
            }
        }
        if (!due() || signedOutHere() || cfCooling() || Date.now() < get(K.failUntil, 0)) return;
        if (Date.now() - get(K.lastTry, 0) < 5 * MIN) return;
        await sleep(2000);
        if (due() && !cfCooling()) await runCheck({});
    }

    start();
})();
