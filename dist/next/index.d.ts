import { createOidcClient, createSessionRegistry } from "@delayou/id-sdk/node";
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
export declare function createDelayouAuth({ issuer, clientId, origin, redis, encryptionKey, allowLocalHttp, transport, }: DelayouAuthOptions): Promise<{
    handle: (request: Request) => Promise<Response>;
}>;
export declare function connectDelayouAuth(env?: NodeJS.ProcessEnv): Promise<{
    handle: (request: Request) => Promise<Response>;
}>;
export {};
