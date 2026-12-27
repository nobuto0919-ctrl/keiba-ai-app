const CACHE = "keiba-ai-v3";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "index.html", "manifest.json", "icon-192.png"]))); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  // 2026-12-07 利用者の希望: 新しい版がすぐ映るように。同じサイトの画面・データはブラウザの控え（GitHub は10分）を使わず毎回確かめる（変わっていなければ短い返事だけ）
  const same = new URL(e.request.url).origin === location.origin;
  e.respondWith(fetch(same ? new Request(e.request.url, {cache: "no-cache", credentials: "same-origin"}) : e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request)));   // 電波が無いときだけ前に見た内容を出す
});
// 2026-11-24 アプリのプッシュ通知（PC の odds_schedule.send_push が送る）。押すとそのレースの画面を開く
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch (_) { d = {body: e.data ? e.data.text() : ""}; }
  // 2026-12-05 利用者の希望: 10分前の買い目の通知は、前に「ネット投票へ」で出した暫定（30分前）の買い目の通知を置き換える（同じ tag）
  const tag = d.final && d.final.id ? "ticket-" + d.final.id.slice(2) : undefined;
  const jobs = [self.registration.showNotification(d.title || "AI競馬予想", {body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", data: {url: d.url || "./", final: d.final || null}, ...(tag ? {tag, renotify: true} : {})})];
  // 2026-11-28 10分前に決まった買い目を覚えて、開いているアプリにも知らせる（アプリの「ネット投票へ」で使う）
  if (d.final && d.final.id) {
    // 2026-11-29 利用者の報告: 押した通知で1回目に出馬表へ移らない。押した時でなく届いた時に行き先を置く（アプリが先に起きても読める。10分以内）
    jobs.push(caches.open("keiba-nav").then(c => c.put("./nav", new Response(JSON.stringify({url: d.url, at: Date.now()}), {headers: {"Content-Type": "application/json"}}))));
    jobs.push(caches.open("keiba-final").then(c => c.put("./final/" + d.final.id, new Response(JSON.stringify(d.final), {headers: {"Content-Type": "application/json"}}))));
    jobs.push(clients.matchAll({type: "window", includeUncontrolled: true}).then(ws => ws.forEach(w => w.postMessage({final: d.final}))));
  }
  e.waitUntil(Promise.all(jobs));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const nd = e.notification.data || {}, url = nd.url || "./";
  // 2026-11-24: 開いているアプリには画面の移動を頼み（iPhone は navigate が効かないことがあるため）、無ければそのレースの画面で開く
  // 2026-11-29 利用者の報告: 1回目に押した通知で出馬表が出ないことがある（眠っているアプリに頼みが届かない・iPhone は開く画面を選べない）。
  //   行き先と10分前の買い目を caches に置き、アプリが起きたとき（起動・戻ったとき）に読んでその画面へ移る
  const jobs = [caches.open("keiba-nav").then(c => c.put("./nav", new Response(JSON.stringify({url, at: Date.now()}), {headers: {"Content-Type": "application/json"}})))];
  if (nd.final && nd.final.id) jobs.push(caches.open("keiba-final").then(c => c.put("./final/" + nd.final.id, new Response(JSON.stringify(nd.final), {headers: {"Content-Type": "application/json"}}))));
  // 2026-12-05 利用者の希望: どの画面を開いていてもそのレースの出馬表へ。開いているアプリに頼んで2秒たっても受け取られなければ（行き先が残っていれば）、そのレースの画面で開き直す
  e.waitUntil(Promise.all(jobs).catch(() => {}).then(() => clients.matchAll({type: "window", includeUncontrolled: true})).then(async ws => {
    for (const w of ws) {
      w.postMessage({nav: url, final: nd.final || undefined});
      if ("navigate" in w) w.navigate(url).catch(() => {});
    }
    if (ws.length) {
      try { await ws[0].focus(); } catch (_) {}
      await new Promise(r => setTimeout(r, 2000));
      try { const c = await caches.open("keiba-nav"); if (!(await c.match("./nav"))) return; } catch (_) {}
    }
    return clients.openWindow(url);
  }));
});
