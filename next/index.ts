import {createHash} from "node:crypto";
import {createOidcClient, createSessionRegistry, readCookie, sessionCookie} from "@delayou/id-sdk/node";
import {createClient} from "redis";

type OidcOptions = Parameters<typeof createOidcClient>[0];
type RegistryOptions = Parameters<typeof createSessionRegistry>[0];

export type DelayouAuthOptions = {
    issuer: string;
    clientId: string;
    origin: string;
    redis: RegistryOptions["redis"];
    encryptionKey: Buffer;
    allowLocalHttp?: boolean;
    transport?: OidcOptions["transport"];
};

const privateHeaders = {
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
};
const organizationId = /^[A-Za-z0-9_-]{1,160}$/;
const sessionLifetimeSeconds = 12 * 60 * 60;

function failure(status: number, error: string) {
    return Response.json({error}, {status, headers: privateHeaders});
}

function redirect(location: URL, cookies: string[] = []) {
    const headers = new Headers({...privateHeaders, location: location.href});
    for (const cookie of cookies) headers.append("set-cookie", cookie);
    return new Response(null, {status: 303, headers});
}

function readOrganization(header: string | null, name: string) {
    const entries = (header ?? "")
        .split(";")
        .map(value => value.trim())
        .filter(value => value.startsWith(name + "="));
    const value = entries.length === 1 ? entries[0].slice(name.length + 1) : "";
    return organizationId.test(value) ? value : null;
}

async function parseSelection(request: Request) {
    if (request.headers.get("content-type")?.split(";", 1)[0]?.trim() !== "application/x-www-form-urlencoded")
        return null;
    const reader = request.body?.getReader();
    if (!reader) return null;
    const decoder = new TextDecoder();
    let size = 0;
    let input = "";
    while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024) {
            await reader.cancel();
            return null;
        }
        input += decoder.decode(value, {stream: true});
    }
    input += decoder.decode();
    const selected = new URLSearchParams(input).getAll("organization");
    return selected.length === 1 && organizationId.test(selected[0]) ? selected[0] : null;
}

export async function createDelayouAuth({
    issuer,
    clientId,
    origin,
    redis,
    encryptionKey,
    allowLocalHttp = false,
    transport,
}: DelayouAuthOptions) {
    const application = new URL(origin);
    const secure = application.protocol === "https:";
    if (
        application.origin !== origin ||
        (!secure &&
            (!allowLocalHttp ||
                application.protocol !== "http:" ||
                !["127.0.0.1", "[::1]", "localhost"].includes(application.hostname)))
    )
        throw Error("Expected a canonical application origin");
    const client = await createOidcClient({
        issuer,
        clientId,
        redirectUri: new URL("/auth/callback", application).href,
        allowLocalHttp,
        transport,
    });
    const namespace = createHash("sha256")
        .update(JSON.stringify([issuer, clientId, origin]))
        .digest("hex");
    const registry = createSessionRegistry({
        redis,
        namespace,
        encryptionKey,
        ttlSeconds: sessionLifetimeSeconds,
        refresh: record => client.refresh(record),
        revoke: token => client.revokeRefreshToken(token),
    });
    const prefix = (secure ? "__Host-dy-" : "dy-local-") + namespace.slice(0, 20);
    const sessionName = prefix + "-session";
    const attemptName = prefix + "-attempt";
    const orgName = prefix + "-organization";
    const cookie = (name: string, value: string | null, maxAgeSeconds = sessionLifetimeSeconds) =>
        sessionCookie(name, value, {secure, maxAgeSeconds});
    const orgCookie = (value: string | null) =>
        value
            ? orgName +
              "=" +
              value +
              "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
              sessionLifetimeSeconds +
              (secure ? "; Secure" : "")
            : cookie(orgName, null);

    async function authenticated(id: string | null) {
        if (!id) return null;
        let record = await registry.get(id);
        if (!record) return null;
        if (record.accessExpiresAt !== undefined && record.accessExpiresAt <= Date.now() + 5000)
            record = await registry.refresh(id);
        if (!record) return null;
        const result = await client.readProfile(record);
        if (!(await registry.get(id))) return null;
        return {
            subject: result.subject,
            name: result.name,
            email: result.email,
            organizations: result.organizations.map(({id, name}) => ({id, name})),
        };
    }

    async function handle(request: Request): Promise<Response> {
        const incoming = new URL(request.url);
        if (incoming.origin !== application.origin && request.headers.get("host") !== application.host)
            return failure(400, "invalid_origin");
        // A framework or proxy can supply an internal origin. Keep the configured issuer callback origin.
        const url = new URL(application);
        url.pathname = incoming.pathname;
        url.search = incoming.search;
        const header = request.headers.get("cookie");
        const id = readCookie(header, sessionName);
        try {
            if (request.method === "GET" && url.pathname === "/auth/login") {
                const login = await client.createLogin();
                await registry.saveAttempt(login.attempt);
                return redirect(login.url, [cookie(attemptName, login.attempt.state, 300)]);
            }
            if (request.method === "GET" && url.pathname === "/auth/callback") {
                const states = url.searchParams.getAll("state");
                const state = readCookie(header, attemptName);
                if (!state || states.length !== 1 || states[0] !== state) return failure(400, "invalid_login");
                const attempt = await registry.takeAttempt(state);
                if (!attempt) return failure(400, "invalid_login");
                let record;
                try {
                    record = await client.completeLogin(url, attempt);
                } catch {
                    return failure(400, "invalid_login");
                }
                if (id) await registry.revoke(id);
                return redirect(application, [
                    cookie(sessionName, await registry.create(record)),
                    cookie(attemptName, null),
                    orgCookie(null),
                ]);
            }
            if (request.method === "GET" && url.pathname === "/api/profile") {
                const profile = await authenticated(id);
                if (!profile) return failure(401, "authentication_required");
                const selected = readOrganization(header, orgName);
                if (selected && !profile.organizations.some(item => item.id === selected))
                    return failure(403, "organization_unavailable");
                return Response.json({...profile, organizationId: selected}, {headers: privateHeaders});
            }
            if (request.method !== "POST" || !["/auth/logout", "/auth/organization"].includes(url.pathname))
                return failure(404, "not_found");
            if (request.headers.get("origin") !== application.origin) return failure(403, "invalid_origin");
            if (url.pathname === "/auth/logout") {
                if (id) await registry.revoke(id);
                return redirect(application, [cookie(sessionName, null), cookie(attemptName, null), orgCookie(null)]);
            }
            const selected = await parseSelection(request);
            if (!selected) return failure(400, "invalid_organization");
            const profile = await authenticated(id);
            if (!profile) return failure(401, "authentication_required");
            if (selected !== "personal" && !profile.organizations.some(item => item.id === selected))
                return failure(403, "organization_unavailable");
            return redirect(application, [orgCookie(selected === "personal" ? null : selected)]);
        } catch {
            return failure(503, "temporarily_unavailable");
        }
    }

    return {handle};
}

export async function connectDelayouAuth(env: NodeJS.ProcessEnv = process.env) {
    const {
        DELAYOU_ISSUER: issuer,
        DELAYOU_CLIENT_ID: clientId,
        DELAYOU_ORIGIN: origin,
        DELAYOU_REDIS_URL: url,
        DELAYOU_SESSION_KEY: key,
        DELAYOU_ALLOW_LOOPBACK: local,
    } = env;
    if (!issuer || !clientId || !origin || !url || !key || !/^[a-f0-9]{64}$/i.test(key))
        throw Error("Missing Delayou ID configuration");
    let connected = false;
    const redis = createClient({
        url,
        disableOfflineQueue: true,
        socket: {
            connectTimeout: 3000,
            reconnectStrategy: attempts => (connected ? Math.min(100 * (attempts + 1), 3000) : false),
        },
    });
    redis.on("error", () => {});
    try {
        await redis.connect();
        const auth = await createDelayouAuth({
            issuer,
            clientId,
            origin,
            redis,
            encryptionKey: Buffer.from(key, "hex"),
            allowLocalHttp: local === "true",
        });
        connected = true;
        return auth;
    } catch (error) {
        if (redis.isOpen) redis.destroy();
        throw error;
    }
}
