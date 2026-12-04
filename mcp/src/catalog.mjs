import {createHash} from "node:crypto";
import {integrationTemplates} from "#cli-project";
import {stacks, sdkVersion, version as cliVersion, cliArchive, site} from "#cli-release";

export const serverVersion = "0.2.0";
const installCLI = "npm install --global " + cliArchive;
const stackNames = Object.keys(stacks);
const templates = Object.fromEntries(
    await Promise.all(stackNames.map(async stack => [stack, await integrationTemplates(stack)]))
);

const summaries = {
    next: "Next.js App Router. Вход, callback и профиль обслуживают серверные маршруты приложения.",
    react: "React. Компонент обращается к серверу Node.js по тому же origin.",
    vue: "Vue 3. Компонент на Composition API показывает состояние сеанса. Вход и выход обрабатывает сервер.",
    svelte: "Svelte 5. Компонент получает профиль с сервера приложения по тому же origin.",
    node: "Node.js. Серверный пример с собственными адресами возврата и хранилищем сеансов Redis.",
    html: "HTML и JavaScript с сервером Node.js. Для входа достаточно ссылки, для выхода — формы.",
    oidc: "Собственная OIDC-библиотека. Зарегистрируйте адрес возврата и подключите Authorization Code с PKCE.",
};

const diagnostics = {
    CONFIG: "В каталоге приложения выполните delayou plan --diff, затем delayou apply. Сверьте стек в delayou.config.json.",
    ENV_FILE:
        "Скопируйте шаблон настроек по пути из delayou-integration.md. Для Next.js это .env.local, для локального сервера Node.js — delayou/.env.local.",
    ISSUER: "Скопируйте OIDC Issuer выбранной среды из карточки приложения в DELAYOU_ISSUER.",
    CLIENT_ID: "Скопируйте Client ID выбранного приложения в DELAYOU_CLIENT_ID.",
    LOGOUT_URI:
        "Сверьте протокол, хост, порт и путь с Logout URI в карточке. Повторите delayou doctor с параметром --logout-uri.",
    LISTEN_PORT: "Укажите свободный порт от 1 до 65535 для DELAYOU_LISTEN_PORT и направьте прокси фронтенда на него.",
    REDIS_URL: "Укажите адрес хранилища сеансов с протоколом redis:// или rediss:// в серверном окружении.",
    SESSION_KEY:
        "Сгенерируйте ключ на сервере командой из delayou-integration.md и сохраните его в DELAYOU_SESSION_KEY.",
    LOOPBACK:
        "Для локального примера Next.js с HTTP включите DELAYOU_ALLOW_LOOPBACK=true. Для рабочего адреса используйте HTTPS.",
    OIDC: "Завершите настройку своей OIDC-библиотеки вручную и проверьте профиль в браузере до входа, во время сеанса и после выхода.",
    DISCOVERY: "Сравните issuer с адресом среды. Проверьте доступность discovery и JWKS.",
    CALLBACK:
        "Сравните протокол, хост, порт и путь с Callback URI в карточке. Повторите delayou doctor с параметром --callback-uri.",
    COOKIE_FLAGS: "Для серверного сеанса проверьте HttpOnly, SameSite, host-only и Secure на HTTPS.",
    GUEST_ACCESS: "Верните 401 или 403 с защищённого серверного маршрута гостю.",
    AUDIENCE: "Проверьте audience и issuer тестового access token.",
    INVALID_TOKEN: "Проверьте подпись, срок, issuer и audience токена на API.",
    LOGOUT: "Очистите cookie приложения и убедитесь, что после выхода профиль закрыт.",
};
const field = values => ({type: "string", enum: values});
const stackField = field(stackNames);
const files = [...new Set(Object.values(templates).flatMap(Object.keys))];

function tool(name, description, properties, required) {
    return {
        name,
        description,
        inputSchema: {
            type: "object",
            additionalProperties: false,
            properties: {version: {...field([sdkVersion]), description: "Версия SDK."}, ...properties},
            required: ["version", ...required],
        },
        annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false},
    };
}
export const tools = [
    tool(
        "get_integration_guide",
        "Получить шаги подключения через опубликованный CLI, инструкцию для стека и проверку входа.",
        {stack: stackField},
        ["stack"]
    ),
    tool(
        "get_example",
        "Получить список шаблонов CLI для стека. Передайте file из списка, чтобы прочитать один шаблон. Пути приведены для нового проекта с npm.",
        {stack: stackField, file: field(files)},
        ["stack"]
    ),
    tool(
        "explain_diagnostic",
        "Получить способ устранения ошибки по коду delayou doctor. Передайте только код.",
        {code: field(Object.keys(diagnostics))},
        ["code"]
    ),
];

const checksum = createHash("sha256")
    .update(JSON.stringify({sdkVersion, cliVersion, stacks, templates, diagnostics, summaries, installCLI}))
    .digest("hex");

export function runTool(name, args) {
    const selected = tools.find(entry => entry.name === name);
    if (!selected || !args || typeof args !== "object" || Array.isArray(args)) return {error: -32602};
    const {properties, required} = selected.inputSchema;
    if (
        required.some(key => !Object.hasOwn(args, key)) ||
        Object.entries(args).some(
            ([key, value]) => !Object.hasOwn(properties, key) || !properties[key].enum.includes(value)
        )
    )
        return {error: -32602};

    const payload = {version: sdkVersion, cliVersion, sha256: checksum, reference: site + "/tooling"};
    if (name === "explain_diagnostic") {
        Object.assign(payload, {code: args.code, message: diagnostics[args.code]});
    } else {
        const {stack, file} = args;
        const template = templates[stack];
        const target = stacks[stack];
        Object.assign(payload, {stack, sdk: target.sdk, reference: target.example});
        if (name === "get_example") {
            if (file && !Object.hasOwn(template, file)) return {error: -32602};
            const url = new URL(target.example);
            const path = url.pathname.match(/\/(?:tree|blob)\/[^/]+\/(.+)$/)?.[1] ?? url.pathname;
            Object.assign(payload, {path, files: Object.keys(template)});
            if (file) Object.assign(payload, {file, content: template[file]});
        } else {
            const rawExamples =
                "https://raw.githubusercontent.com/MobileSolutionsCompany/delayou-id-sdk/node-custom-routes-v2/";
            const markdown =
                stack === "oidc"
                    ? site + "/oidc/markdown"
                    : stack === "next" || stack === "react"
                      ? rawExamples + "README.md"
                      : rawExamples +
                        "examples/node-custom-routes/" +
                        (["vue", "svelte"].includes(stack) ? "frontends/" + stack + "/" : "") +
                        "README.md";
            Object.assign(payload, {
                summary: summaries[stack],
                markdown,
                commands: {
                    installCLI,
                    plan: "delayou plan --stack " + stack + " --diff",
                    apply: "delayou apply --stack " + stack,
                    doctor: "delayou doctor",
                },
                guide: template["delayou-integration.md"],
            });
        }
    }
    return {
        result: {content: [{type: "text", text: JSON.stringify(payload)}], structuredContent: payload, isError: false},
    };
}
