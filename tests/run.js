// Serve the project folder and open /tests/run.html. Runs the real script with faked GM_*, location, document.
const nav = (p, b) => `<ul class="modtabs"><li><a href="/vein/mods/207?tab=posts">Posts ${p}</a></li>${b === null ? '' : `<li><a href="/vein/mods/207?tab=bugs">Bugs ${b}</a></li>`}</ul>`;
const li = (id, who, text, kids = '') => `<li class="comment " id="comment-${id}"><div class="comment-head"><span class="comment-name"><a> ${who} </a></span></div><div class="comment-content"><time data-date="1"></time><div class="comment-content-text" id="comment-content-${id}">${text}</div></div><ol class="comment-kids">${kids}</ol></li>`;
const pager = (w, n, sel) => n < 2 ? '<div class="pagination"><a class="page-selected">1</a></div>' : `<div class="pagination"><a class="page-selected"> ${sel} </a><a onclick="return window.RH_${w}.Send('page', '${n}');">${n}</a></div>`;
const rh = (w, o) => `<script>RH.id = '${w}'; RH.in_items = JSON.parse(${JSON.stringify('{"search_text":""}')}); RH.out_items = JSON.parse(${JSON.stringify(JSON.stringify(o))});</` + 'script>';
const posts = (lis, count, b = 0, pages = 1) => `<title>Mod</title><body>${nav(count, b)}${rh('CommentContainer', { game_id: 8175, object_id: 207, page_size: 10 })}<div id="comment-container"><h2 id="comment-count" data-comment-count="${count}"></h2>${pager('CommentContainer', pages, 1)}<ol>${lis}</ol></div>`;
const row = (id, title, n) => `<tr class="mod-issue-row" data-issue-id="${id}"><td><a class="issue-title">${title}</a></td><td class="table-bug-replies">${n}</td></tr>`;
const bugs = (rows, n) => `<title>Mod</title><body>${nav(2, n)}<div id="tab-modbugs"><select id="status"><option value="-1" selected>All</option></select>${rows ? `<table>${rows}</table>` : 'No issues reported at this time.'}</div>`;
const LIM = 'too many requests';
const CH = '<title>Just a moment...</title><body>Performing security verification';
const P = 'https://www.nexusmods.com/vein/mods/207?tab=posts', B = P.replace('posts', 'bugs');
const two = li(1, 'XestrangedX', 'Not working.<br>Help', li(2, 'Bea', 'Which version?'));
const mine = li(1, 'XestrangedX', 'Not working.', li(2, 'VitaKaninen', 'Which version?'));
const p2 = `<div id="comment-container">${pager('CommentContainer', 2, 2)}<ol>${li(3, 'Al', 'old')}</ol></div>`;
const S = 'https://steamcommunity.com/sharedfiles/filedetails/?id=55';
const R = 'https://steamcommunity.com/comment/PublishedFile_Public/render/7656/55/';
const sPage = '<title>Steam Workshop::Mine</title><body><div class="workshopItemTitle">Mine</div><div class="commentthread_area" id="commentthread_PublishedFile_Public_7656_55_area"></div>';
const sc = (id, who, text, own) => `<div class="commentthread_comment" id="comment_${id}"><a class="commentthread_author_link" href="https://steamcommunity.com/profiles/${own ? 7656 : 1}"><bdi>${who}</bdi></a>${own === 'badge' ? '<span class="commentthread_workshop_authorbadge"> [author]</span>' : ''}<div class="commentthread_comment_text">${text}</div></div>`;
const sj = (list, total) => JSON.stringify({ success: true, total_count: total, comments_html: list.join('') });
const MINE = (items) => `<body><div class="workshopBrowsePagingInfo">Showing 1-${items.length} of ${items.length} entries</div><div class="workshopBrowseItems">${items.map(([id, t]) => `<div class="workshopItem"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${id}&searchtext="><div class="workshopItemTitle">${t}</div></a></div>`).join('')}</div>`;
const NOTE = (id, ts, text, owner = '111', type = '5', read = 0) => ({ notification_id: String(id), notification_type: 3, timestamp: ts, read, body_data: JSON.stringify({ owner_steam_id: owner, forum_id: '9' + id, type, text, json_data: { title: 'Thread ' + id } }) });
const NOTES = (list) => `<body><div id="application_config" data-notifications="${JSON.stringify({ notifications: list, unread_count: 0 }).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></div>`;
const API = (mods) => JSON.stringify({ data: { mods: { totalCount: mods.length, nodes: mods.map(([id, name]) => ({ modId: id, name, status: 'published', game: { domainName: 'vein' } })) } } });

let src;
// One simulated page load sharing `w` (store, pages) with earlier ones.
async function load(w, url = 'https://steamcommunity.com/', html = '<body>', wait = 400) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const menu = {};
    w.doc = doc;
    const g = {
        GM_getValue: (k) => w.store[k] === undefined ? undefined : JSON.parse(w.store[k]),
        GM_setValue: (k, v) => { w.store[k] = JSON.stringify(v); },
        GM_deleteValue: (k) => { delete w.store[k]; },
        GM_addValueChangeListener() {}, GM_unregisterMenuCommand() {},
        GM_registerMenuCommand: (c, f) => { menu[c] = f; return c; },
        GM_openInTab: (u, o) => { const t = {}; (o.active ? w.tabs : w.bg).push({ u, t }); return t; },
        GM_xmlhttpRequest: (o) => {
            w.reqs.push(o.url);
            const r = o.url.includes('/my/myworkshopfiles/') ? (w.mine === undefined ? MINE([]) : w.mine)
                : o.url.endsWith('/notifications') ? (w.notes === undefined ? NOTES([]) : w.notes)
                : o.url.includes('api.nexusmods') ? (w.api === undefined ? API([]) : w.api)
                : typeof w.pages === 'function' ? w.pages(o.url, o) : w.pages[o.url];
            setTimeout(() => r === undefined ? o.onerror() : o.onload({ status: r === CH ? 403 : r === LIM ? 429 : 200, responseText: r, responseHeaders: '' }), 1);
        },
        GM_info: { script: { version: 'test' } }, location: new URL(url), document: doc, confirm: () => true,
        setTimeout: (f, ms) => setTimeout(f, f.name === 'beat' ? 1e6 : Math.min(ms, 8)),
    };
    new Function(...Object.keys(g), src)(...Object.values(g));
    await new Promise(r => setTimeout(r, wait));
    return menu;
}
// Nexus 207 already checked once (baseline taken), so its items alert.
const world = (pages, urls = [P]) => ({ store: { nc_urls: JSON.stringify(urls), nc_seen: JSON.stringify({ 'vein/207': { posts: {}, bugs: {} } }) }, bg: [], tabs: [], reqs: [], pages });
const val = (w, k) => w.store[k] && JSON.parse(w.store[k]);
const day = (w) => { w.store.nc_lastOk = String(Date.now() - 25 * 36e5); w.store.nc_lastTry = '0'; };
const alerts = (w) => val(w, 'nc_alerts') || [];
const banner = (w) => Array.from(w.doc.documentElement.children).some(e => e.style && e.style.top === '12px');
const problem = (w) => (val(w, 'nc_report') || { lines: [] }).lines.filter(l => l.startsWith('⚠')).join();

const T = {
    async 'new posts alert, reply nested; banner on any page, no background tabs'(ok) {
        const w = world({ [P]: posts(two, 2) });
        await load(w);
        ok(alerts(w).length === 2, alerts(w));
        ok(alerts(w)[0].text === 'Not working. Help' && alerts(w)[0].who === 'XestrangedX', alerts(w)[0]);
        ok(alerts(w)[1].who === 'Bea' && alerts(w)[1].text === 'Which version?', alerts(w)[1]);
        ok(val(w, 'nc_lastOk') > 0 && !val(w, 'nc_lock') && !val(w, 'nc_run'), w.store);
        ok(!w.bg.length && !w.tabs.length, w.bg);
        ok(banner(w), 'no banner');
        ok(!w.reqs.includes(B), w.reqs);
        const n = w.reqs.length;
        await load(w);
        ok(w.reqs.length === n, 'second load within 24h fetched');
        day(w);
        await load(w);
        ok(alerts(w).length === 2 && w.reqs.length > n, 'repeat run');
    },
    async 'own comments and own bugs are ignored'(ok) {
        const w = world((u) => u === P ? posts(mine, 2, 1) : u === B ? bugs(row(9, 'Crash', 1), 1)
            : '<span class="comment-name"><a>VitaKaninen</a></span>');
        w.store.nc_countOwn = 'true';
        const m = await load(w);
        ok(alerts(w).length === 1 && alerts(w)[0].who === 'XestrangedX', alerts(w));
        ok(val(w, 'nc_lastOk') > 0, w.store);
        ok(!Object.keys(m).some(k => /own/.test(k)), Object.keys(m));
    },
    async 'two tabs at once run one check'(ok) {
        const w = world({ [P]: posts(two, 2) });
        await Promise.all([load(w), load(w)]);
        ok(w.reqs.filter(u => u === P).length === 1, w.reqs);
    },
    async 'challenge: one tab, live harvest after passing'(ok) {
        const w = world({ [P]: CH, [B]: CH });
        await load(w);
        ok(w.tabs.length === 1 && w.tabs[0].u === P, w.tabs);
        ok(!val(w, 'nc_lastOk'), 'lastOk set');
        w.store.nc_lastTry = '0';
        await load(w);
        await load(w);
        ok(w.tabs.length === 1, 'opened again');
        await load(w, P + '&__cf_chl_rt_tk=x', CH);
        ok(w.tabs.length === 1 && val(w, 'nc_cf'), 'challenge page');
        await load(w, P, posts(two, 2, 1));
        ok(alerts(w).length === 2 && banner(w), w.store);
        ok(w.tabs.length === 2 && w.tabs[1].u === B, w.tabs);
        await load(w, B, bugs(row(9, 'Crash', 0), 1));
        ok(alerts(w).length === 3 && alerts(w)[2].text === 'Crash', alerts(w));
        ok(val(w, 'nc_lastOk') > 0, 'not done');
    },
    async 'closed challenge waits an hour, then reopens'(ok) {
        const w = world({ [P]: CH });
        await load(w);
        w.tabs[0].t.onclose();
        w.store.nc_lastTry = '0';
        await load(w);
        ok(w.tabs.length === 1, 'early');
        const c = val(w, 'nc_cf');
        c.opened -= 37e5;
        w.store.nc_cf = JSON.stringify(c);
        w.store.nc_lastTry = '0';
        await load(w);
        ok(w.tabs.length === 2, w.tabs);
    },
    async 'passing but always blocked cannot loop'(ok) {
        const w = world({ [P]: CH });
        await load(w);
        for (let i = 0; i < 5; i++) await load(w, 'https://www.nexusmods.com/vein', '<title>x</title><body>hi');
        ok(w.tabs.length === 2, w.tabs.length);
    },
    async 'bugs: new, then new reply'(ok) {
        let n = 1;
        const w = world((u) => u === P ? posts(two, 2, 1) : u === B ? bugs(row(9, 'Crash', n), 1)
            : '<span class="comment-name"><a>Bob</a></span><div class="comment-content-text">boom</div>');
        await load(w);
        const b = alerts(w).filter(a => a.tab === 'Bugs');
        ok(b.length === 1 && b[0].who === 'Bob' && b[0].text === 'Crash: boom', b);
        n = 2;
        day(w);
        await load(w);
        ok(alerts(w).filter(a => a.tab === 'Bugs').length === 2, alerts(w));
    },
    async 'posts pagination walks while new'(ok) {
        const w = world((u) => u === P ? posts(two, 3, 0, 2) : p2);
        await load(w);
        ok(alerts(w).length === 3, alerts(w));
        ok(w.reqs.some(u => u.endsWith('CommentContainer?RH_CommentContainer=game_id:8175,object_id:207,page_size:10,page:2')), w.reqs);
        day(w);
        const k = w.reqs.length;
        await load(w);
        ok(!w.reqs.slice(k).some(u => /Widgets/.test(u)), 'walked with nothing new');
    },
    async 'blocked page 2 warns and is re-walked next time'(ok) {
        let good = false;
        const w = world((u) => u === P ? posts(two, 3, 0, 2) : good ? p2 : CH);
        await load(w);
        ok(/page 2/.test(problem(w)) && w.tabs.length === 0, val(w, 'nc_report'));
        good = true;
        day(w);
        await load(w);
        ok(alerts(w).some(a => a.k.endsWith('/3')), alerts(w));
    },
    async 'layout change fails loudly; disabled bugs fine; count mismatch warns'(ok) {
        const w = world({ [P]: '<title>Mod</title><body>' + nav(2, 0) });
        await load(w);
        ok(problem(w) && !alerts(w).length && !val(w, 'nc_lastOk'), val(w, 'nc_report'));
        ok(Object.keys(await load(w)).includes('⚠ Show last report'), 'menu mark');
        const x = world({ [P]: posts(two, 2, null) });
        await load(x);
        ok(val(x, 'nc_lastOk') > 0 && alerts(x).length === 2, x.store);
        const y = world({ [P]: posts(two, 5) });
        await load(y);
        ok(/says 5/.test(problem(y)), val(y, 'nc_report'));
    },
    async 'banner: every page, not on a challenge, dismissal sticks; menu items'(ok) {
        const w = world({ [P]: posts(two, 2) });
        const m = await load(w);
        ok(Object.keys(m).join() === 'Check now,Settings,Show last report,Reset saved state', Object.keys(m));
        await load(w, 'https://steamcommunity.com/id/x/');
        ok(banner(w), 'steam page');
        await load(w, B, bugs('', 0));
        ok(banner(w), 'nexus page');
        await load(w, P, CH);
        ok(!banner(w), 'challenge page');
        w.store.nc_alerts = JSON.stringify(alerts(w).slice(1));
        await load(w);
        ok(banner(w) && alerts(w).length === 1, 'one left');
        w.store.nc_alerts = '[]';
        await load(w);
        ok(!banner(w), 'dismissed');
    },
    async 'a never-checked tab takes its items as seen, without alerts'(ok) {
        const w = world({ [P]: posts(two, 2) });
        delete w.store.nc_seen;
        await load(w);
        ok(!alerts(w).length && val(w, 'nc_seen')['vein/207'].posts[2] === 1, w.store);
        ok(/first check, 2 existing/.test(val(w, 'nc_report').lines.join()), val(w, 'nc_report'));
    },
    async 'steam: first check silent, then new comments alert, own ignored, read before Nexus'(ok) {
        let list = [sc(1, 'Ann', 'hi')];
        const w = world((u, o) => u === S ? sPage : u === R ? sj(list, list.length) : u === P ? posts(two, 2) : undefined, [P, S]);
        await load(w);
        ok(w.reqs.indexOf(R) === w.reqs.indexOf(S) + 1 && w.reqs.indexOf(P) > w.reqs.indexOf(R), w.reqs);
        ok(alerts(w).length === 2 && !alerts(w).some(a => a.tab === 'Comments'), alerts(w));
        ok(val(w, 'nc_names')['steam/55'] === 'Mine', w.store);
        list = [sc(4, 'Me', 'reply', 'badge'), sc(3, 'Me2', 'reply', true), sc(2, 'Bob', 'Crash<br>on load')].concat(list);
        day(w);
        await load(w);
        const c = alerts(w).filter(a => a.tab === 'Comments');
        ok(c.length === 1 && c[0].who === 'Bob' && c[0].text === 'Crash on load' && c[0].mod === 'Mine' && c[0].url === S, c);
        ok(c[0].k === 'steam/55/comments/2', c[0].k);
        ok(w.reqs.filter(u => u === S).length === 1, 'item page read again');
    },
    async 'steam: walks 50 at a time while new, warns on count mismatch'(ok) {
        const all = Array.from({ length: 60 }, (_, i) => sc(100 + i, 'U' + i, 't'));
        const w = world((u, o) => u === S ? sPage : u === R ? sj(all.slice(+/start=(\d+)/.exec(o.data)[1]).slice(0, 50), 61) : undefined, [S]);
        w.store.nc_seen = JSON.stringify({ 'steam/55': { comments: {} } });
        await load(w);
        ok(alerts(w).length === 60 && w.reqs.filter(u => u === R).length === 2, w.reqs);
        ok(/Steam says 61/.test(problem(w)), val(w, 'nc_report'));
        day(w);
        const k = w.reqs.length;
        await load(w);
        ok(w.reqs.slice(k).filter(u => u === R).length === 1, 'walked with nothing new');
    },
    async 'steam: missing thread fails loudly; bad list entries are reported'(ok) {
        const w = world({ [S]: '<title>Steam Workshop</title><body>gone' }, [S, 'https://example.com/x']);
        await load(w);
        ok(/comment thread not found/.test(problem(w)) && /Not a mod page/.test(problem(w)) && !val(w, 'nc_lastOk'), val(w, 'nc_report'));
    },
    async 'discovery: old mods added silently, a new one alerts, a removed one stays removed'(ok) {
        const page = (id) => `<title>Steam Workshop::N${id}</title><body><div class="commentthread_area" id="commentthread_PublishedFile_Public_7656_${id}_area"></div>`;
        const w = world((u) => {
            const s = /filedetails\/\?id=(\d+)$/.exec(u), r = /render\/\d+\/(\d+)\/$/.exec(u);
            return s ? page(s[1]) : r ? sj([sc(r[1] + '1', 'Ann', 'hi ' + r[1])], 1) : u === P ? posts(two, 2) : u === B ? bugs('', 0) : undefined;
        });
        w.mine = MINE([[55, 'Old one']]);
        w.api = API([[207, 'SSM']]);
        await load(w);
        ok(val(w, 'nc_urls').length === 2 && val(w, 'nc_urls')[1] === S, val(w, 'nc_urls'));
        ok(alerts(w).length === 2 && !alerts(w).some(a => a.tab === 'Comments'), alerts(w));
        ok(val(w, 'nc_names')['vein/207'] === 'SSM' && val(w, 'nc_names')['steam/55'] === 'Old one', val(w, 'nc_names'));
        w.store.nc_urls = JSON.stringify([P]);
        w.mine = MINE([[55, 'Old one'], [56, 'New one']]);
        day(w);
        await load(w);
        ok(val(w, 'nc_urls').join() === [P, S.replace('55', '56')].join(), val(w, 'nc_urls'));
        const c = alerts(w).filter(a => a.tab === 'Comments');
        ok(c.length === 1 && c[0].text === 'hi 56' && c[0].mod === 'New one', c);
        ok(/Added to the list: Steam – New one/.test(val(w, 'nc_report').lines.join()), val(w, 'nc_report'));
    },
    async 'steam: own found items skip the item page; a wrong remembered owner is looked up again'(ok) {
        const mineR = R.replace('7656', '76561198164083348');
        const w = world((u) => u === S ? sPage : u === R ? sj([sc(1, 'Ann', 'hi')], 1) : u === mineR ? own : undefined, [S]);
        let own = sj([sc(1, 'Ann', 'hi')], 1);
        w.mine = MINE([[55, 'Mine']]);
        await load(w);
        ok(w.reqs.includes(mineR) && !w.reqs.includes(S) && val(w, 'nc_lastOk') > 0, w.reqs);
        own = JSON.stringify({ success: false, error: 'This profile is private.' });
        day(w);
        await load(w);
        ok(w.reqs.includes(S) && w.reqs.includes(R) && val(w, 'nc_owners')['steam/55'] === '7656', w.reqs);
        ok(!problem(w), val(w, 'nc_report'));
    },
    async 'steam: 429 stops all Steam requests, Nexus still read, rest resumed later'(ok) {
        let lim = true;
        const S2 = S.replace('55', '56'), R2 = R.replace('55', '56');
        const w = world((u) => u === P ? posts(two, 2) : lim ? LIM : u === S || u === S2 ? sPage.replace('_55_', u === S ? '_55_' : '_56_') : u === R || u === R2 ? sj([], 0) : undefined, [S, S2, P]);
        await load(w);
        ok(w.reqs.includes(S) && !w.reqs.includes(S2), w.reqs);
        ok(alerts(w).length === 2 && /rate limiting/.test(problem(w)) && val(w, 'nc_failUntil') > 0 && !val(w, 'nc_lastOk'), w.store);
        ok(val(w, 'nc_run').todo.filter(x => x.mod.site === 'steam').length === 2, val(w, 'nc_run'));
        lim = false;
        w.store.nc_failUntil = '0';
        w.store.nc_lastTry = '0';
        await load(w);
        ok(w.reqs.includes(R) && w.reqs.includes(R2) && val(w, 'nc_lastOk') > 0, w.reqs);
        ok(w.reqs.filter(u => u === P).length === 1, 'Nexus read twice');
    },
    async 'signed out of Steam: nothing starts, then the check runs after signing in'(ok) {
        const ssr = (id) => `<script type="application/json">${JSON.stringify({ route: '/x', loaderData: [JSON.stringify({ steamid: id })] })}</` + 'script>';
        for (const mark of ["<script>g_steamID = false;</" + 'script>', ssr('0')]) {
            const w = world({ [P]: posts(two, 2) });
            const m = await load(w, undefined, '<body>' + mark);
            ok(!w.reqs.length && !val(w, 'nc_lastTry'), w.reqs);
            await m['Check now']();
            ok(!w.reqs.length, 'Check now while signed out');
            await load(w, undefined, '<body>' + ssr('7656') + '<script>g_steamID = "7656";</' + 'script>');
            ok(alerts(w).length === 2 && val(w, 'nc_lastOk') > 0, w.store);
        }
    },
    async 'sign-in page in answer to a background request stops the check quietly'(ok) {
        const w = world({ [P]: posts(two, 2) });
        w.mine = '<title>Sign In</title><body><script>g_steamID = false;</' + 'script>';
        await load(w);
        ok(val(w, 'nc_report').status === 'signedout' && !problem(w) && !val(w, 'nc_failUntil') && !val(w, 'nc_run') && w.reqs.length === 1, val(w, 'nc_report'));
        delete w.mine;
        w.store.nc_lastTry = '0';
        await load(w);
        ok(alerts(w).length === 2 && val(w, 'nc_lastOk') > 0, w.store);
    },
    async 'discovery: a changed Workshop page warns, check still runs'(ok) {
        const w = world({ [P]: posts(two, 2) });
        w.mine = '<title>Something else</title><body>new layout';
        await load(w);
        ok(/Could not list your Steam/.test(problem(w)) && alerts(w).length === 2 && val(w, 'nc_lastOk') > 0, val(w, 'nc_report'));
    },
    async 'mentions: first read alerts only unread ones, then new comments naming vita alert once'(ok) {
        const w = world({ [P]: posts('', 0) });
        const old = [NOTE(1, 100, 'thanks Vita', '111', '5', 1), NOTE(7, 50, 'hi vita')];
        w.notes = NOTES(old);
        await load(w);
        ok(alerts(w).length === 1 && alerts(w)[0].k === 'mention/7' && val(w, 'nc_mentions') === 100, w.store);
        w.store.nc_alerts = '[]';
        w.notes = NOTES([...old, NOTE(2, 200, '@VITAkanin fixed?'), NOTE(3, 210, 'no name here'),
            NOTE(4, 220, 'vita on own item', '76561198164083348'), NOTE(5, 230, 'ask vitaK', '222', '7'),
            { notification_id: '6', notification_type: 10, timestamp: 300, body_data: '{}' }]);
        day(w);
        await load(w);
        const a = alerts(w);
        ok(a.length === 2 && a[0].k === 'mention/2' && a[0].mod === 'Thread 2' && a[0].url.endsWith('?id=92') && a[1].url.endsWith('/notifications'), a);
        ok(val(w, 'nc_mentions') === 230, val(w, 'nc_mentions'));
        day(w);
        await load(w);
        ok(alerts(w).length === 2, 'repeated');
        w.notes = '<body>changed';
        day(w);
        await load(w);
        ok(/Steam mentions: could not/.test(problem(w)) && val(w, 'nc_lastOk') > Date.now() - 6e4, val(w, 'nc_report'));
    },
    async 'mentions: opening the notifications page checks it at once, with no request'(ok) {
        const w = world({});
        w.store.nc_lastOk = String(Date.now());
        w.store.nc_mentions = '100';
        const N = 'https://steamcommunity.com/profiles/76561198164083348/notifications';
        await load(w, N, NOTES([NOTE(1, 100, 'vita old'), NOTE(2, 150, 'thanks VITA'), NOTE(3, 160, 'nothing')]));
        ok(alerts(w).length === 1 && alerts(w)[0].k === 'mention/2' && banner(w) && !w.reqs.length && val(w, 'nc_mentions') === 160, w);
        await load(w, N, NOTES([NOTE(2, 150, 'thanks VITA')]));
        ok(alerts(w).length === 1 && val(w, 'nc_mentions') === 160, alerts(w));
        await load(w, N, '<body><script>g_steamID = false;</' + 'script>' + NOTES([NOTE(4, 170, 'vita')]).slice(6));
        ok(alerts(w).length === 1, 'signed out');
    },
    async 'comment quoting the challenge text is not a challenge'(ok) {
        const w = world({ [P]: posts(li(1, 'A', 'Performing security verification Just a moment'), 1) });
        await load(w);
        ok(alerts(w).length === 1 && !w.tabs.length, w);
    },
    async 'network failure: quiet, retried; reset works'(ok) {
        const w = world({});
        const m = await load(w);
        ok(!alerts(w).length && val(w, 'nc_failUntil') > 0 && !val(w, 'nc_lastOk'), w.store);
        w.pages = { [P]: posts(two, 2) };
        await m['Check now']();
        ok(alerts(w).length === 2, alerts(w));
        m['Reset saved state']();
        ok(!alerts(w).length && !val(w, 'nc_seen'), w.store);
        await m['Check now']();
        ok(!alerts(w).length && val(w, 'nc_seen')['vein/207'].posts[1] === 1 && val(w, 'nc_urls').length === 1, 'after reset');
    },
};

(async () => {
    src = await (await fetch('../Comment-Alert.user.js', { cache: 'no-store' })).text();
    const out = [];
    let bad = 0;
    for (const [name, f] of Object.entries(T)) {
        const errs = [];
        let i = 0;
        try { await f((c, info) => { i++; if (!c) errs.push('#' + i + ' ' + JSON.stringify(info).slice(0, 500)); }); }
        catch (e) { errs.push(String(e.stack)); }
        if (errs.length) bad++;
        out.push((errs.length ? 'FAIL ' : 'ok   ') + name + (errs.length ? ' :: ' + errs.join(' | ') : ''));
    }
    document.getElementById('out').textContent = out.join('\n') + '\nDONE ' + bad + ' failed';
})();
