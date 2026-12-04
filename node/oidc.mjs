import * as oidc from "openid-client";

function safeReturnTo(path) {
    return typeof path === "string" && /^\/(?!\/)\S*$/.test(path) && !path.includes("\\") ? path : "/";
}

function local(url) {
    return (
        url.protocol === "http:" &&
        (url.hostname === "127.0.0.1" ||
            url.hostname === "[::1]" ||
            url.hostname === "localhost" ||
            url.hostname.endsWith(".localhost"))
    );
}

function extract(tokens, previous) {
    const claims = tokens.claims();
    const subject = claims?.sub ?? previous?.subject;
    if (
        typeof subject !== "string" ||
        !subject ||
        (previous && previous.subject !== subject) ||
        typeof tokens.access_token !== "string" ||
        !tokens.access_token
    )
        throw Error("Invalid OIDC token response");
    const expiry = tokens.expiresIn();
    return {
        subject,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token ?? previous?.refreshToken,
        idToken: tokens.id_token ?? previous?.idToken,
        accessExpiresAt: typeof expiry === "number" ? Date.now() + expiry * 1000 : undefined,
    };
}

export async function revokeOidcRefreshToken(config, token) {
    if (token) await oidc.tokenRevocation(config, token, {token_type_hint: "refresh_token"});
}

export async function createOidcClient({issuer, clientId, redirectUri, allowLocalHttp = false, transport, scope}) {
    const authority = new URL(issuer);
    const callback = new URL(redirectUri);
    const valid = url =>
        !url.username && !url.password && !url.hash && (url.protocol === "https:" || (allowLocalHttp && local(url)));
    if (!valid(authority) || !valid(callback) || authority.search || callback.search || !clientId)
        throw new TypeError("Invalid OIDC configuration");
    const options = {timeout: 8, execute: [oidc.enableNonRepudiationChecks]};
    if (allowLocalHttp && local(authority)) {
        options.execute.push(oidc.allowInsecureRequests);
        options[oidc.customFetch] = (input, init) => {
            const url = new URL(input);
            if (url.origin !== authority.origin) throw Error("Unexpected local OIDC endpoint");
            const headers = new Headers(init.headers);
            if (url.hostname.endsWith(".localhost")) {
                headers.set("x-forwarded-host", authority.host);
                url.hostname = "127.0.0.1";
            }
            return (transport ?? fetch)(url, {...init, headers, redirect: "error"});
        };
    } else if (transport) options[oidc.customFetch] = transport;
    const config = await oidc.discovery(
        authority,
        clientId,
        {id_token_signed_response_alg: "RS256"},
        oidc.None(),
        options
    );
    const metadata = config.serverMetadata();
    if (!metadata.revocation_endpoint) throw Error("Issuer does not publish token revocation");
    return {
        async createLogin({returnTo = "/", prompt} = {}) {
            const attempt = {
                state: oidc.randomState(),
                nonce: oidc.randomNonce(),
                verifier: oidc.randomPKCECodeVerifier(),
                expiresAt: Date.now() + 300000,
                returnTo: safeReturnTo(returnTo),
            };
            const url = oidc.buildAuthorizationUrl(config, {
                redirect_uri: callback.href,
                scope: scope ?? "openid profile email offline_access urn:zitadel:iam:org:project:role:member",
                response_type: "code",
                state: attempt.state,
                nonce: attempt.nonce,
                code_challenge_method: "S256",
                code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
                ...(prompt ? {prompt} : {}),
            });
            return {url, attempt};
        },
        async completeLogin(callbackUrl, attempt) {
            const url = new URL(callbackUrl);
            if (
                url.origin !== callback.origin ||
                url.pathname !== callback.pathname ||
                !attempt ||
                !Number.isFinite(attempt.expiresAt) ||
                attempt.expiresAt <= Date.now() ||
                !attempt.state ||
                !attempt.nonce ||
                !attempt.verifier
            )
                throw Error("Invalid OIDC callback");
            return extract(
                await oidc.authorizationCodeGrant(config, url, {
                    expectedState: attempt.state,
                    expectedNonce: attempt.nonce,
                    pkceCodeVerifier: attempt.verifier,
                    idTokenExpected: true,
                })
            );
        },
        async readProfile(session) {
            const claims = await oidc.fetchUserInfo(config, session.accessToken, session.subject);
            const memberships = claims["urn:zitadel:iam:org:project:roles"]?.member;
            const organizations = Object.entries(memberships ?? {})
                .filter(([id]) => /^[a-z0-9_-]{1,160}$/i.test(id))
                .map(([id, name]) => ({id, name: typeof name === "string" && name ? name : id}));
            return {subject: claims.sub, name: claims.name, email: claims.email, organizations};
        },
        async refresh(record) {
            if (!record.refreshToken) throw Error("Refresh token unavailable");
            return extract(await oidc.refreshTokenGrant(config, record.refreshToken), record);
        },
        revokeRefreshToken: token => revokeOidcRefreshToken(config, token),
    };
}
