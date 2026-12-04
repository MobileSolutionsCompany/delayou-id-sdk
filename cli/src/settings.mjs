import {readFile, lstat} from "node:fs/promises";
import {resolve, join} from "node:path";
import {parseEnv} from "node:util";
import {stacks, version} from "./release.mjs";

function parseUrl(value) {
    try {
        return value ? new URL(value) : undefined;
    } catch {
        return undefined;
    }
}
const loopback = hostname =>
    hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "localhost" || hostname.endsWith(".localhost");
const validWeb = url =>
    url &&
    !url.username &&
    !url.password &&
    !url.hash &&
    (url.protocol === "https:" || (url.protocol === "http:" && loopback(url.hostname)));
async function readLocal(path) {
    try {
        const info = await lstat(path);
        if (info.isFile() && info.size <= 1024 * 1024) return readFile(path, "utf8");
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
}

export async function checkSettings(directory, options = {}) {
    const root = resolve(directory);
    const checks = [];
    const result = {templateVersion: version, checks};
    function record(code, status, detail) {
        checks.push({code, status, detail});
    }
    const source = await readLocal(join(root, "delayou.config.json"));
    let stack;
    try {
        stack = JSON.parse(source).stack;
    } catch {
        /* Missing or incomplete configuration. */
    }
    if (typeof stack !== "string" || !Object.hasOwn(stacks, stack)) {
        record(
            "CONFIG",
            "failed",
            "Не найден корректный delayou.config.json. Выполните plan, затем apply в каталоге приложения."
        );
        return result;
    }
    if (stack === "oidc") {
        record("OIDC", "manual", "Для своей OIDC-библиотеки проверьте настройки и вход по delayou-integration.md.");
        return result;
    }
    const next = stack === "next";
    const file = next ? ".env.local" : "delayou/.env.local";
    const envText = await readLocal(join(root, file));
    if (envText === undefined) {
        record(
            "ENV_FILE",
            "failed",
            "Скопируйте " +
                (next ? ".env.delayou.example" : "delayou/.env.example") +
                " в " +
                file +
                " и заполните реквизиты."
        );
        return result;
    }
    const env = parseEnv(envText);
    function check(code, valid, ok, fail) {
        record(code, valid ? "passed" : "failed", valid ? ok : fail);
    }
    const authority = parseUrl(env.DELAYOU_ISSUER);
    check(
        "ISSUER",
        validWeb(authority) && !authority.search,
        "Issuer задан.",
        "Скопируйте OIDC Issuer из карточки приложения."
    );
    check(
        "CLIENT_ID",
        env.DELAYOU_CLIENT_ID?.trim(),
        "Client ID задан.",
        "Заполните DELAYOU_CLIENT_ID значением из карточки приложения."
    );
    const app = parseUrl(env.DELAYOU_ORIGIN);
    const validOrigin =
        validWeb(app) &&
        env.DELAYOU_ORIGIN === app.origin &&
        (app.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(app.hostname));
    const callback = next ? validOrigin && new URL("/auth/callback", app) : parseUrl(env.DELAYOU_CALLBACK_URI);
    const logout = next ? validOrigin && new URL("/", app) : parseUrl(env.DELAYOU_LOGOUT_URI);
    const validLocalApp = next
        ? validOrigin
        : callback?.protocol === "http:" && callback.hostname === "127.0.0.1" && callback.port;
    const validCallback = validLocalApp && validWeb(callback) && !callback.search;
    check(
        "CALLBACK",
        validCallback && (!("callback-uri" in options) || options["callback-uri"] === callback.href),
        "Callback URI проверен" + ("callback-uri" in options ? " и совпал с адресом из карточки." : " локально."),
        next
            ? "Проверьте DELAYOU_ORIGIN и зарегистрированный путь /auth/callback."
            : "Для локального сервера задайте Callback URI вида http://127.0.0.1:порт/путь без query. Сверьте адрес с карточкой."
    );
    check(
        "LOGOUT_URI",
        validCallback &&
            validWeb(logout) &&
            logout.origin === callback.origin &&
            (!("logout-uri" in options) || options["logout-uri"] === logout.href),
        "Logout URI проверен" + ("logout-uri" in options ? " и совпал с адресом из карточки." : " локально."),
        "Сверьте Logout URI с карточкой, включая протокол, хост, порт и путь."
    );
    const redis = parseUrl(env.DELAYOU_REDIS_URL);
    if (!next && env.DELAYOU_LISTEN_PORT) {
        const port = Number(env.DELAYOU_LISTEN_PORT);
        check(
            "LISTEN_PORT",
            Number.isInteger(port) && port > 0 && port <= 65535,
            "Порт локального сервера задан.",
            "Укажите порт от 1 до 65535 в DELAYOU_LISTEN_PORT."
        );
    }
    check(
        "REDIS_URL",
        redis?.hostname && ["redis:", "rediss:"].includes(redis.protocol),
        "Адрес Redis задан.",
        "Укажите адрес Redis в DELAYOU_REDIS_URL."
    );
    check(
        "SESSION_KEY",
        /^[a-f0-9]{64}$/i.test(env.DELAYOU_SESSION_KEY ?? ""),
        "Формат ключа сеанса проверен.",
        "Сгенерируйте серверный ключ по инструкции."
    );
    if (next && (app?.protocol === "http:" || authority?.protocol === "http:"))
        check(
            "LOOPBACK",
            env.DELAYOU_ALLOW_LOOPBACK === "true",
            "Локальный HTTP включён.",
            "Для локального HTTP укажите DELAYOU_ALLOW_LOOPBACK=true."
        );
    return result;
}
