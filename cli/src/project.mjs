import {createHash, randomUUID} from "node:crypto";
import {lstat, readFile, readdir, realpath, link, unlink, writeFile, mkdir} from "node:fs/promises";
import {join, dirname} from "node:path";
import {archive, sdkVersion, stacks, version} from "./release.mjs";

const projectManagers = [
    ["yarn.lock", "yarn"],
    ["pnpm-lock.yaml", "pnpm"],
    ["package-lock.json", "npm"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
];

async function fileInfo(path) {
    try {
        return await lstat(path);
    } catch (error) {
        if (error.code === "ENOENT") return undefined;
        throw error;
    }
}

async function readIfPresent(path) {
    const info = await fileInfo(path);
    if (!info) return undefined;
    // Links and unusual files are always conflicts. They must never be read or overwritten.
    return info.isFile() && info.size <= 1024 * 1024 ? readFile(path, "utf8") : null;
}

async function parentDirectory(root, relativePath, create = false) {
    const parts = relativePath.split("/").slice(0, -1);
    let current = root;
    for (const part of parts) {
        current = join(current, part);
        let info;
        try {
            info = await lstat(current);
        } catch (error) {
            if (error.code !== "ENOENT") throw error;
            if (!create) return undefined;
            try {
                await mkdir(current);
            } catch (error) {
                if (error.code !== "EEXIST") throw error;
            }
            info = await lstat(current);
        }
        if (!info.isDirectory()) return null;
    }
    return current;
}

async function detect(root) {
    const source = await readIfPresent(join(root, "package.json"));
    const manifest = source ? JSON.parse(source) : {};
    const deps = {...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies};
    const stack =
        ["next", "vue", "svelte", "react"].find(name => Object.hasOwn(deps, name)) ??
        ((await fileInfo(join(root, "index.html")))?.isFile() ? "html" : source ? "node" : "oidc");
    const configured = /^(npm|yarn|pnpm|bun)@/.exec(manifest.packageManager ?? "")?.[1];
    const locks = await Promise.all(
        projectManagers.map(async ([name, manager]) => {
            try {
                return (await lstat(join(root, name))).isFile() ? manager : null;
            } catch (error) {
                if (error.code === "ENOENT") return null;
                throw error;
            }
        })
    );
    const available = [...new Set(locks.filter(Boolean))];
    const app = (await parentDirectory(root, "app/route.ts"))
        ? "app"
        : (await parentDirectory(root, "src/app/route.ts"))
          ? "src/app"
          : "app";
    return {stack, app, manager: configured ?? (available.length === 1 ? available[0] : "unspecified")};
}

async function template(name) {
    const text = await readFile(new URL("../templates/" + name, import.meta.url), "utf8");
    return text.replaceAll("\r\n", "\n");
}

export function isFrontend(stack) {
    return ["react", "vue", "svelte"].includes(stack);
}

export async function integrationTemplates(stack, manager = "npm", app = "app") {
    const target = stacks[stack];
    const frontend = isFrontend(stack);
    const origin = "http://127.0.0.1:" + (frontend ? 5173 : stack === "next" ? 3000 : 13748);
    const config =
        JSON.stringify(
            {
                schemaVersion: 1,
                templateVersion: version,
                sdkVersion: target.sdk ? sdkVersion : null,
                dependencies: target.sdk ? {[target.sdk]: archive} : {},
                stack,
                packageManager: manager,
                routes: {
                    login: target.login,
                    callback: target.callback,
                    logout: target.logout,
                    profile: target.profile,
                    resource: target.resource,
                },
            },
            null,
            4
        ) + "\n";
    const guide = [
        "# Интеграция Delayou ID",
        "",
        "Версия шаблона " + version + ". Выбранный стек — " + stack + ".",
        "",
        "[Руководство для выбранного стека](" + target.example + ")",
        "",
        ...(target.sdk
            ? [
                  "1. В карточке приложения зарегистрируйте Callback URI `" +
                      origin +
                      target.callback +
                      "` и Logout URI `" +
                      origin +
                      "/` либо подставьте свои адреса из карточки" +
                      (stack === "next" ? " с путями /auth/callback и /." : "."),
                  "2. Скопируйте `" +
                      (stack === "next"
                          ? ".env.delayou.example` в `.env.local"
                          : "delayou/.env.example` в `delayou/.env.local") +
                      "`. Заполните issuer, Client ID и адреса. Укажите доступный Redis. Сгенерируйте ключ на сервере командой `node -e \"console.log(require('node:crypto').randomBytes(32).toString('hex'))\"`. Сохраните его в DELAYOU_SESSION_KEY. Исключите .env.local из Git.",
                  stack === "next"
                      ? "3. Выполните `" + installSdk(manager) + "`, запустите Next.js и откройте `/delayou`. После входа вы вернётесь на главную. Откройте `/api/profile`, чтобы увидеть свой subject."
                      : "3. Выполните `npm install --prefix delayou`, затем `npm start --prefix delayou`. Это сервер локального примера.",
                  ...(frontend
                      ? [
                            (stack === "react"
                                ? "4. Выполните `" +
                                  installSdk(manager) +
                                  "`. Подключите DelayouProfile из `delayou-profile.tsx`"
                                : "4. Подключите `src/delayou/DelayouProfile." + stack + "`") +
                                " на странице своего приложения.",
                            "5. В vite.config.js объявите `backend` перед defineConfig. Добавьте маршруты в server.proxy существующей конфигурации.",
                            "",
                            "```js",
                            "const backend = {target: 'http://127.0.0.1:13748', changeOrigin: false};",
                            "```",
                            "",
                            "```js",
                            "proxy: { '/auth/': backend, '/api/profile': backend, '/account': backend }",
                            "```",
                            "",
                            "При своём callback за пределами /auth/ добавьте его путь. Параметр changeOrigin: false сохраняет адрес приложения при проверке запроса. Запустите фронтенд на " +
                                origin +
                                " (или своём зарегистрированном адресе).",
                        ]
                      : []),
                  "",
                  "Запустите `delayou doctor --project .` для проверки настроек. Откройте приложение, войдите и сверьте subject в /api/profile. После выхода сервер должен вернуть 401.",
              ]
            : [
                  "Реализуйте обработчики входа, callback и выхода в своей OIDC-библиотеке по руководству. Проверьте доступ гостя, серверный профиль и выход.",
              ]),
        "",
    ].join("\n");
    const files = {"delayou.config.json": config, "delayou-integration.md": guide};
    if (target.sdk) {
        const next = stack === "next";
        const env = [
            "DELAYOU_ISSUER=",
            "DELAYOU_CLIENT_ID=",
            ...(next
                ? ["DELAYOU_ORIGIN=" + origin, "DELAYOU_ALLOW_LOOPBACK=true"]
                : [
                      "DELAYOU_CALLBACK_URI=" + origin + target.callback,
                      "DELAYOU_LOGOUT_URI=" + origin + "/",
                      ...(frontend ? ["DELAYOU_LISTEN_PORT=13748"] : []),
                  ]),
            "DELAYOU_REDIS_URL=redis://127.0.0.1:16379",
            "DELAYOU_SESSION_KEY=",
            "",
        ].join("\n");
        files[next ? ".env.delayou.example" : "delayou/.env.example"] = env;
        if (!next) {
            files["delayou/.gitignore"] = ".env.local\nnode_modules/\n";
            files["delayou/server.mjs"] = await template("server.mjs");
            files["delayou/index.html"] = await template("index.html");
            files["delayou/package.json"] =
                JSON.stringify(
                    {
                        name: "delayou-local-server",
                        private: true,
                        type: "module",
                        engines: {node: ">=22"},
                        scripts: {start: "node --env-file=.env.local server.mjs"},
                        dependencies: {[target.sdk]: archive, redis: "^5.0.0"},
                    },
                    null,
                    2
                ) + "\n";
        }
        if (stack === "vue" || stack === "svelte") {
            const component = "DelayouProfile." + stack;
            files["src/delayou/" + component] = await template(component);
            files["src/delayou/profile.js"] = await template("profile.js");
        }
    }
    if (stack === "next") {
        files[app + "/_delayou-auth.ts"] = [
            'import {connectDelayouAuth} from "@delayou/id-sdk/next";',
            "",
            "let auth: ReturnType<typeof connectDelayouAuth> | undefined;",
            "export async function handleDelayou(request: Request) {",
            "    auth ??= connectDelayouAuth().catch(error => {",
            "        auth = undefined;",
            "        throw error;",
            "    });",
            "    return (await auth).handle(request);",
            "}",
            "",
        ].join("\n");
        const route =
            'import {handleDelayou} from "../../_delayou-auth";\n\nexport const runtime = "nodejs";\nexport const GET = handleDelayou;\n';
        files[app + "/auth/[...delayou]/route.ts"] = route + "export const POST = handleDelayou;\n";
        files[app + "/api/profile/route.ts"] = route;
        files[app + "/delayou/page.tsx"] = [
            "export default function DelayouIntegration() {",
            "    return (",
            "        <main>",
            "            <h1>Delayou ID</h1>",
            '            <a href="/auth/login">Войти</a>',
            '            <a href="/api/profile">Проверить профиль</a>',
            '            <form method="post" action="/auth/logout"><button>Выйти</button></form>',
            "        </main>",
            "    );",
            "}",
            "",
        ].join("\n");
    }
    if (stack === "react") {
        files["delayou-profile.tsx"] = [
            'import {useEffect, useState} from "react";',
            'import {SignInButton, UserMenu, OrganizationSwitcher} from "@delayou/id-sdk/react";',
            "",
            "type Profile = {subject: string; name?: string; email?: string; organizations: {id: string; name: string}[]; organizationId: string | null};",
            "export function DelayouProfile() {",
            "    const [profile, setProfile] = useState<Profile | null>();",
            "    const [error, setError] = useState(false);",
            "    useEffect(() => {",
            "        const signal = new AbortController();",
            '        void fetch("/api/profile", {cache: "no-store", signal: signal.signal}).then(async response => {',
            "            if (response.status === 401 || response.status === 403) return null;",
            '            if (!response.ok) throw Error("Profile unavailable");',
            "            return (await response.json()) as Profile;",
            "        }).then(setProfile).catch(() => {if (!signal.signal.aborted) setError(true);});",
            "        return () => signal.abort();",
            "    }, []);",
            '    if (error) return <p role="alert">Профиль недоступен.</p>;',
            '    if (profile === undefined) return <p role="status">Загрузка профиля…</p>;',
            "    if (!profile) return <SignInButton />;",
            "    return <><UserMenu profile={profile} />{profile.organizations?.length > 0 && <OrganizationSwitcher organizations={profile.organizations} current={profile.organizationId} />}</>;",
            "}",
            "",
        ].join("\n");
    }
    return files;
}

function installSdk(manager) {
    return (["yarn", "pnpm", "bun"].includes(manager) ? manager + " add " : "npm install ") + archive;
}

export async function inspectProject(directory, requestedStack) {
    const root = await realpath(directory);
    const detected = await detect(root);
    const stack = requestedStack ?? detected.stack;
    const generated = await integrationTemplates(stack, detected.manager, detected.app);
    const files = await Promise.all(
        Object.entries(generated).map(async ([path, content]) => {
            const parent = await parentDirectory(root, path);
            const existing = parent ? await readIfPresent(join(root, path)) : parent;
            const candidates = /\/(route\.ts|page\.tsx)$/.test(path) ? [path.replace(/\.[^.]+$/, "")] : [];
            if (path.endsWith("/auth/[...delayou]/route.ts"))
                candidates.push(
                    ...["login", "callback", "logout", "organization"].map(
                        name => detected.app + "/auth/" + name + "/route"
                    )
                );
            const extensions = ["js", "jsx", "ts", "tsx", "mjs", "cjs", "mts", "cts"];
            let overlaps = false;
            if (
                path.endsWith("/auth/[...delayou]/route.ts") &&
                (await parentDirectory(root, detected.app + "/auth/route.ts"))
            ) {
                const names = await readdir(join(root, detected.app, "auth"));
                overlaps = names.some(name => name.startsWith("[") && name !== "[...delayou]");
            }
            for (const stem of candidates) {
                for (const extension of extensions) {
                    const alternative = stem + "." + extension;
                    if (alternative === path || !(await parentDirectory(root, alternative))) continue;
                    if (await fileInfo(join(root, alternative))) overlaps = true;
                }
            }
            const status = overlaps
                ? "conflict"
                : existing === undefined
                  ? "create"
                  : typeof existing === "string" && existing.replaceAll("\r\n", "\n") === content
                    ? "unchanged"
                    : "conflict";
            return {path, status, content};
        })
    );
    return {root, stack, manager: detected.manager, files};
}

export function publicPlan(plan) {
    const files = plan.files.map(({path, status, content}) => {
        const templateSha256 = createHash("sha256").update(content).digest("hex");
        const lines = content.trimEnd().split("\n");
        const diff =
            status === "create"
                ? [
                      "--- /dev/null",
                      "+++ b/" + path,
                      "@@ -0,0 +1," + lines.length + " @@",
                      ...lines.map(line => "+" + line),
                  ].join("\n")
                : undefined;
        return {path, status, templateSha256, diff, suggestedContent: status === "conflict" ? content : undefined};
    });
    return {schemaVersion: 1, templateVersion: version, stack: plan.stack, packageManager: plan.manager, files};
}

export async function applyProject(plan) {
    if (plan.files.some(file => file.status === "conflict")) return false;
    for (const file of plan.files) {
        if (file.status !== "create") continue;
        const destination = join(plan.root, file.path);
        const parent = await parentDirectory(plan.root, file.path, true);
        if (!parent) return false;
        const temporary = join(dirname(destination), ".delayou-" + randomUUID());
        await writeFile(temporary, file.content, {flag: "wx", mode: 0o600, flush: true});
        try {
            // A hard link publishes a complete file atomically and cannot replace another writer's file.
            try {
                await link(temporary, destination);
            } catch (error) {
                if (error.code === "EEXIST") return false;
                throw error;
            }
        } finally {
            await unlink(temporary);
        }
    }
    return true;
}
