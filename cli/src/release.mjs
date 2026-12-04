export const version = "0.2.0";
export const sdkVersion = "0.1.0";
export const site = "https://id.delayou.biz/docs/" + sdkVersion;
const repo = "MobileSolutionsCompany/delayou-id-sdk";
const tags = "https://codeload.github.com/" + repo + "/tar.gz/refs/tags/";
export const archive = tags + "v" + sdkVersion;
export const cliArchive = tags + "cli-v" + version;
const examples = "https://github.com/" + repo + "/tree/node-custom-routes-v2/examples/";
const node = {
    sdk: "@delayou/id-sdk",
    example: examples + "node-custom-routes",
    callback: "/auth/callback",
    login: "/auth/login",
    logout: "/auth/logout",
    profile: "/api/profile",
};

export const stacks = {
    next: {...node, example: examples + "next-app"},
    react: {...node, example: "https://github.com/" + repo + "/blob/cli-v0.2.0/README.md"},
    vue: {...node, example: node.example + "/frontends/vue"},
    svelte: {...node, example: node.example + "/frontends/svelte"},
    node,
    html: node,
    oidc: {
        sdk: null,
        example: site + "/oidc",
        callback: "/callback",
        login: "/login",
        logout: "/logout",
        profile: "/profile",
        resource: "/api/me",
    },
};
