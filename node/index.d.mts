import type {Configuration} from "openid-client";

export type LoginAttempt = {
    state: string;
    nonce: string;
    verifier: string;
    expiresAt: number;
    returnTo: string;
};
export type SessionRecord = {
    subject: string;
    accessToken: string;
    refreshToken?: string;
    idToken?: string;
    accessExpiresAt?: number;
};
export type UserProfile = {
    subject: string;
    name?: string;
    email?: string;
    organizations: {id: string; name: string}[];
};
export type RedisEval = {
    eval(script: string, options: {keys: string[]; arguments: string[]}): Promise<unknown>;
};
export interface SessionRegistry {
    saveAttempt(attempt: LoginAttempt): Promise<void>;
    takeAttempt(state: string | null): Promise<LoginAttempt | null>;
    create(record: SessionRecord): Promise<string>;
    get(id: string | null): Promise<SessionRecord | null>;
    refresh(id: string | null): Promise<SessionRecord | null>;
    revoke(id: string | null): Promise<boolean>;
}
export function createSessionRegistry(options: {
    redis: RedisEval;
    namespace: string;
    encryptionKey: Uint8Array;
    refresh: (record: SessionRecord) => Promise<SessionRecord>;
    revoke: (token: string) => Promise<void>;
    ttlSeconds?: number;
    waitMilliseconds?: number;
}): SessionRegistry;
export class SessionOperationError extends Error {
    constructor(code: string, cause?: unknown);
    readonly code: string;
}
export function createOidcClient(options: {
    issuer: string;
    clientId: string;
    redirectUri: string;
    allowLocalHttp?: boolean;
    transport?: typeof fetch;
    scope?: string;
}): Promise<{
    createLogin(options?: {returnTo?: string; prompt?: string}): Promise<{url: URL; attempt: LoginAttempt}>;
    completeLogin(callbackUrl: URL | string, attempt: LoginAttempt): Promise<SessionRecord>;
    readProfile(session: SessionRecord): Promise<UserProfile>;
    refresh(session: SessionRecord): Promise<SessionRecord>;
    revokeRefreshToken(token: string): Promise<void>;
}>;
export function revokeOidcRefreshToken(config: Configuration, token?: string): Promise<void>;
export function sessionCookie(
    name: string,
    value: string | null,
    options?: {secure?: boolean; maxAgeSeconds?: number}
): string;
export function readCookie(header: string | null, name: string): string | null;
