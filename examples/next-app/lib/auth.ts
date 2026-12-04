import {connectDelayouAuth} from "@delayou/id-sdk/next";

let auth: ReturnType<typeof connectDelayouAuth> | undefined;

export async function handle(request: Request) {
    auth ??= connectDelayouAuth().catch(error => {
        auth = undefined;
        throw error;
    });
    try {
        return await (await auth).handle(request);
    } catch {
        return Response.json(
            {error: "temporarily_unavailable"},
            {
                status: 503,
                headers: {"cache-control": "private, no-store"},
            }
        );
    }
}
