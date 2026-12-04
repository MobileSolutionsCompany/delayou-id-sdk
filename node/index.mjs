export {createOidcClient, revokeOidcRefreshToken} from "./oidc.mjs";
export {createSessionRegistry, SessionOperationError} from "./session-registry.mjs";

const namePattern = /^[A-Za-z0-9_-]+$/;
const valuePattern = /^[A-Za-z0-9_-]{43}$/;

export function sessionCookie(name, value, {secure = true, maxAgeSeconds = 86400} = {}) {
    if (
        !namePattern.test(name) ||
        (value !== null && !valuePattern.test(value)) ||
        !Number.isSafeInteger(maxAgeSeconds) ||
        maxAgeSeconds < 1
    )
        throw new TypeError("Invalid session cookie");
    return (
        name +
        "=" +
        (value ?? "") +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
        (value === null ? 0 : maxAgeSeconds) +
        (secure ? "; Secure" : "")
    );
}

export function readCookie(header, name) {
    if (!namePattern.test(name)) throw new TypeError("Invalid session cookie name");
    const matches = (header ?? "")
        .split(";")
        .map(field => field.trim())
        .filter(field => field.startsWith(name + "="));
    if (matches.length !== 1) return null;
    const value = matches[0].slice(name.length + 1);
    return valuePattern.test(value) ? value : null;
}
