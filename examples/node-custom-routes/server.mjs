import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import {createOidcClient, createSessionRegistry, readCookie, sessionCookie} from "@delayou/id-sdk/node";
import {createClient} from "redis";

const {
    DELAYOU_ISSUER: issuer,
    DELAYOU_CLIENT_ID: clientId,
    DELAYOU_CALLBACK_URI: redirectUri,
    DELAYOU_LOGOUT_URI: logoutUri,
    DELAYOU_REDIS_URL: redisUrl,
    DELAYOU_SESSION_KEY: key,
} = process.env;
const callback = new URL(redirectUri);
const signedOut = new URL(logoutUri);
const {origin} = callback;
const frontend = process.argv[2] ?? "html";
if (!["html", "vue", "svelte"].includes(frontend)) throw Error("Choose html, vue or svelte");
const bundle = frontend === "html" ? null : await readFile(new URL(`./frontends/${frontend}/dist/app.js`, import.meta.url));
const homePage = bundle
    ? '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Вход через Delayou ID</title><div id="app"></div><script type="module" src="/app.js"></script></html>'
    : await readFile(new URL("./index.html", import.meta.url), "utf8");
if (callback.protocol !== "http:" || callback.hostname !== "127.0.0.1" || !callback.port || signedOut.origin !== origin)
    throw Error("Set both return URLs to the same local application on 127.0.0.1 with an explicit port");
if (!redisUrl || !/^[a-f0-9]{64}$/i.test(key ?? "")) throw Error("Configure Redis and a 32-byte hex session key");

const oidc = await createOidcClient({issuer, clientId, redirectUri, allowLocalHttp: true});
const redis = createClient({url: redisUrl});
redis.on("error", () => console.error("Session storage unavailable"));
await redis.connect();
const namespace = createHash("sha256")
    .update(JSON.stringify([issuer, clientId, origin]))
    .digest("hex");
const sessions = createSessionRegistry({
    namespace,
    redis,
    encryptionKey: Buffer.from(key, "hex"),
    refresh: oidc.refresh,
    revoke: oidc.revokeRefreshToken,
});
const sessionName = "dy_session_" + namespace.slice(0, 20);
const attemptName = "dy_attempt_" + namespace.slice(0, 20);
// This example only listens on HTTP loopback. The SDK sets HttpOnly and SameSite=Lax.
const cookie = (name, value, maxAgeSeconds) => sessionCookie(name, value, {secure: false, maxAgeSeconds});
const navigation = '<a href="/auth/login">Войти через Delayou ID</a> · <a href="/account">Личный кабинет</a>';
const logoutForm = '<form method="post" action="/auth/logout"><button>Выйти</button></form>';

createServer(async (req, res) => {
    res.setHeader("cache-control", "private, no-store");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("x-content-type-options", "nosniff");
    const json = (status, data) =>
        res.writeHead(status, {"content-type": "application/json"}).end(JSON.stringify(data));
    // Let same-origin HTML forms send Origin so the logout handler can validate the POST.
    const html = body =>
        res.writeHead(200, {"content-type": "text/html; charset=utf-8", "referrer-policy": "same-origin"}).end(body);
    const redirect = location => res.writeHead(303, {location}).end();
    try {
        const url = new URL(req.url, origin);
        if (req.headers.host !== callback.host || url.origin !== origin) return json(400, {error: "invalid_origin"});
        if (bundle && req.method === "GET" && url.pathname === "/app.js")
            return res.writeHead(200, {"content-type": "text/javascript; charset=utf-8"}).end(bundle);
        const id = readCookie(req.headers.cookie, sessionName);
        if (req.method === "GET" && url.pathname === "/auth/login") {
            const {url: authorize, attempt} = await oidc.createLogin();
            await sessions.saveAttempt(attempt);
            res.setHeader("set-cookie", cookie(attemptName, attempt.state, 300));
            return redirect(authorize.href);
        }
        if (req.method === "GET" && url.pathname === callback.pathname) {
            const state = url.searchParams.get("state");
            if (!state || state !== readCookie(req.headers.cookie, attemptName))
                return json(400, {error: "invalid_attempt"});
            const attempt = await sessions.takeAttempt(state);
            if (!attempt) return json(400, {error: "expired_attempt"});
            const record = await oidc.completeLogin(url, attempt);
            const session = await sessions.create(record);
            res.setHeader("set-cookie", [cookie(attemptName, null), cookie(sessionName, session)]);
            return redirect("/");
        }
        if (req.method === "POST" && url.pathname === "/auth/logout") {
            if (req.headers.origin !== origin) return json(403, {error: "invalid_origin"});
            await sessions.revoke(id);
            res.setHeader("set-cookie", [cookie(sessionName, null), cookie(attemptName, null)]);
            return redirect(signedOut.href);
        }
        if (req.method === "GET" && (url.pathname === "/api/profile" || url.pathname === "/account")) {
            const api = url.pathname === "/api/profile";
            const record = await sessions.get(id);
            if (!record) return api ? json(401, {error: "authentication_required"}) : redirect("/");
            if (api) return json(200, {subject: record.subject});
            const subjectText = record.subject.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
            return html("<h1>Личный кабинет</h1><code>" + subjectText + "</code>" + logoutForm);
        }
        if (req.method === "GET" && url.href === signedOut.href && signedOut.href !== origin + "/")
            return html("<h1>Вы вышли из приложения</h1>" + navigation);
        if (req.method === "GET" && url.pathname === "/") return html(homePage);
        return json(404, {error: "not_found"});
    } catch {
        return json(503, {error: "temporarily_unavailable"});
    }
}).listen(Number(callback.port), callback.hostname);
