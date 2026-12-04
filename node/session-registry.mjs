import {createCipheriv, createDecipheriv, createHash, randomBytes} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";

const opaque = /^[A-Za-z0-9_-]{43}$/;
const transition = `
local action = ARGV[1]
local key = KEYS[1]
local phase = redis.call('HGET', key, 'phase')
if action == 'create' then
    if phase then return false end
    local clock = redis.call('TIME')
    redis.call('HSET', key, 'phase', 'active', 'record', ARGV[2], 'expires', tonumber(clock[1]) + tonumber(ARGV[3]))
    redis.call('EXPIRE', key, tonumber(ARGV[3]) + 120)
    return true
end
if not phase then return {'missing'} end
local clock = redis.call('TIME')
local expired = tonumber(clock[1]) >= tonumber(redis.call('HGET', key, 'expires'))
if expired and (action == 'read' or action == 'begin-refresh') then return {'missing'} end
if action == 'begin-refresh' and phase == 'active' then
    redis.call('HSET', key, 'phase', 'refreshing', 'operation', ARGV[2])
    return {'claimed', redis.call('HGET', key, 'record')}
end
if action == 'complete-refresh' or action == 'fail-refresh' then
    if redis.call('HGET', key, 'operation') ~= ARGV[2] then return {'missing'} end
    redis.call('HDEL', key, 'operation')
    local nextPhase = 'active'
    if action == 'fail-refresh' then nextPhase = 'uncertain'
    elseif phase == 'draining' then nextPhase = 'revoking' end
    redis.call('HSET', key, 'phase', nextPhase)
    if action == 'complete-refresh' then redis.call('HSET', key, 'record', ARGV[3]) end
    if expired and nextPhase == 'active' then return {'missing'} end
    return {nextPhase}
end
if action == 'begin-revoke' then
    if phase == 'active' then
        phase = 'revoking'
        redis.call('HSET', key, 'phase', phase)
    elseif phase == 'refreshing' then
        phase = 'draining'
        redis.call('HSET', key, 'phase', phase)
    end
end
if action == 'complete-revoke' and phase == 'revoking' then
    redis.call('HDEL', key, 'record')
    redis.call('HSET', key, 'phase', 'revoked')
    phase = 'revoked'
end
if phase == 'active' or (action == 'begin-revoke' and phase == 'revoking') then
    return {phase, redis.call('HGET', key, 'record')}
end
return {phase}
`;

export class SessionOperationError extends Error {
    constructor(code, cause) {
        super(code, {cause});
        this.name = "SessionOperationError";
        this.code = code;
    }
}

export function createSessionRegistry({
    redis,
    namespace,
    encryptionKey,
    refresh,
    revoke,
    ttlSeconds = 86400,
    waitMilliseconds = 12000,
}) {
    if (
        !redis?.eval ||
        typeof namespace !== "string" ||
        !namespace ||
        !(encryptionKey instanceof Uint8Array) ||
        encryptionKey.length !== 32 ||
        typeof refresh !== "function" ||
        typeof revoke !== "function" ||
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < 60 ||
        !Number.isSafeInteger(waitMilliseconds) ||
        waitMilliseconds < 1
    )
        throw new TypeError("Invalid session registry configuration");
    const base = "dy:sdk:v1:" + createHash("sha256").update(namespace).digest("hex") + ":";
    // Keep the shared key separate from Redis. The record cannot be copied to another handle.
    function seal(key, record) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
        cipher.setAAD(Buffer.from(key));
        const body = Buffer.concat([cipher.update(JSON.stringify(record), "utf8"), cipher.final()]);
        return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
    }
    function open(key, record) {
        const bytes = Buffer.from(record, "base64url");
        const decipher = createDecipheriv("aes-256-gcm", encryptionKey, bytes.subarray(0, 12));
        decipher.setAAD(Buffer.from(key));
        decipher.setAuthTag(bytes.subarray(12, 28));
        return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
    }
    const number = () => randomBytes(32).toString("base64url");
    const session = id => base + "session:" + id;
    const step = (key, ...args) => redis.eval(transition, {keys: [key], arguments: args});
    const valid = record =>
        record &&
        typeof record.subject === "string" &&
        record.subject &&
        typeof record.accessToken === "string" &&
        record.accessToken &&
        (record.refreshToken === undefined || typeof record.refreshToken === "string");
    async function wait(key, action, pending) {
        const end = Date.now() + waitMilliseconds;
        for (;;) {
            const next = await step(key, action);
            if (next[0] !== pending) return next;
            if (Date.now() >= end) throw new SessionOperationError("session_operation_pending");
            await delay(40);
        }
    }
    return {
        async saveAttempt(attempt) {
            const ttl = Math.min(300, Math.ceil((attempt?.expiresAt - Date.now()) / 1000));
            if (!opaque.test(attempt?.state ?? "") || !Number.isSafeInteger(ttl) || ttl < 1)
                throw new TypeError("Invalid login attempt");
            const key = base + "login:" + attempt.state;
            const stored = await redis.eval("return redis.call('SET',KEYS[1],ARGV[1],'EX',ARGV[2],'NX')", {
                keys: [key],
                arguments: [seal(key, attempt), String(ttl)],
            });
            if (stored !== "OK") throw Error("Login attempt already exists");
        },
        async takeAttempt(state) {
            if (!opaque.test(state ?? "")) return null;
            const key = base + "login:" + state;
            const encoded = await redis.eval("return redis.call('GETDEL',KEYS[1])", {keys: [key], arguments: []});
            if (!encoded) return null;
            const attempt = open(key, encoded);
            return attempt.expiresAt > Date.now() ? attempt : null;
        },
        async create(record) {
            if (!valid(record)) throw new TypeError("Invalid session record");
            const id = number();
            const key = session(id);
            if (!(await step(key, "create", seal(key, record), String(ttlSeconds))))
                throw Error("Session already exists");
            return id;
        },
        async get(id) {
            if (!opaque.test(id ?? "")) return null;
            const key = session(id);
            const [phase, record] = await wait(key, "read", "refreshing");
            return phase === "active" ? open(key, record) : null;
        },
        async refresh(id) {
            if (!opaque.test(id ?? "")) return null;
            const key = session(id);
            const operation = number();
            const [phase, record] = await step(key, "begin-refresh", operation);
            if (phase === "refreshing") {
                const [current, latest] = await wait(key, "read", "refreshing");
                return current === "active" ? open(key, latest) : null;
            }
            if (phase !== "claimed") return null;
            let updated;
            try {
                const previous = open(key, record);
                updated = await refresh(previous);
                if (!valid(updated) || updated.subject !== previous.subject) throw Error("Refresh subject changed");
            } catch (cause) {
                // A timeout may follow a successful rotation. Do not restore the old token or certify revocation.
                await step(key, "fail-refresh", operation);
                throw new SessionOperationError("refresh_outcome_uncertain", cause);
            }
            const [next] = await step(key, "complete-refresh", operation, seal(key, updated));
            return next === "active" ? updated : null;
        },
        async revoke(id) {
            if (!opaque.test(id ?? "")) return false;
            const key = session(id);
            const [phase, encrypted] = await wait(key, "begin-revoke", "draining");
            if (phase === "missing") return false;
            if (phase === "revoked") return true;
            if (phase !== "revoking") throw new SessionOperationError("refresh_outcome_uncertain");
            try {
                const record = open(key, encrypted);
                if (record.refreshToken) await revoke(record.refreshToken);
            } catch (cause) {
                throw new SessionOperationError("revocation_pending", cause);
            }
            const [completed] = await step(key, "complete-revoke");
            return completed === "revoked";
        },
    };
}
