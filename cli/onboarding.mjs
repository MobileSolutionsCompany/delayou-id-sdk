#!/usr/bin/env node
import {inspectProject, applyProject, publicPlan} from "./src/project.mjs";
import {checkSettings} from "./src/settings.mjs";
import {stacks, version} from "./src/release.mjs";

const choices = Object.keys(stacks).join("|");
const help = `Delayou ID CLI
  delayou plan  [--project <папка>] [--stack ${choices}] [--diff] [--json]
  delayou apply [--project <папка>] [--stack <стек>] [--json]
  delayou doctor [--project <папка>] [--callback-uri <URI>] [--logout-uri <URI>] [--json]

plan определяет стек и показывает файлы. apply создаёт их после проверки конфликтов.
doctor проверяет локальные настройки. Передайте URI из карточки для точного сравнения.`;

async function main([command, ...args]) {
    if (!command || command === "--help" || args.includes("--help")) return console.log(help);
    if (command === "--version") return console.log(version);
    if (!["plan", "apply", "doctor"].includes(command)) throw new UsageError("Неизвестная команда.");
    const allowed =
        command === "doctor"
            ? ["project", "callback-uri", "logout-uri", "json"]
            : ["project", "stack", "json", ...(command === "plan" ? ["diff"] : [])];
    const options = Object.create(null);
    while (args.length) {
        const flag = args.shift();
        const key = flag.slice(2);
        if (!flag.startsWith("--") || !allowed.includes(key) || key in options)
            throw new UsageError("Неизвестный или повторный параметр.");
        if (key === "json" || key === "diff") options[key] = true;
        else {
            if (!args[0] || args[0].startsWith("--")) throw new UsageError("Укажите значение параметра --" + key + ".");
            options[key] = args.shift();
        }
    }
    const root = options.project ?? process.cwd();
    if (command === "doctor") {
        const result = await checkSettings(root, options);
        if (options.json) console.log(JSON.stringify(result, null, 2));
        else for (const item of result.checks) console.log(item.status + " " + item.code + " · " + item.detail);
        process.exitCode = result.checks.some(item => item.status === "failed")
            ? 1
            : result.checks.some(item => item.status === "manual")
              ? 2
              : 0;
        return;
    }
    if (options.stack && !Object.hasOwn(stacks, options.stack)) throw new UsageError("Выберите стек: " + choices + ".");
    const plan = await inspectProject(root, options.stack);
    const result = publicPlan(plan);
    if (command === "apply") {
        result.applied = await applyProject(plan);
        if (!result.applied) process.exitCode = 1;
    }
    if (options.json) return console.log(JSON.stringify(result, null, 2));
    console.log("Стек: " + result.stack + " · CLI " + version);
    for (const file of result.files) {
        console.log(file.status + " " + file.path);
        if (options.diff && (file.diff || file.suggestedContent)) console.log(file.diff ?? file.suggestedContent);
    }
    if (command === "plan")
        console.log("Для применения повторите команду с apply. Для просмотра шаблонов добавьте --diff.");
    else
        console.log(
            result.applied
                ? "Откройте delayou-integration.md в проекте и выполните шаги подключения."
                : "Обнаружен конфликт. Проверьте перечисленные файлы и повторите plan."
        );
}
class UsageError extends Error {}
try {
    await main(process.argv.slice(2));
} catch (error) {
    console.error(
        error instanceof UsageError
            ? error.message + " См. delayou --help."
            : "Не удалось прочитать или подготовить проект. Проверьте путь, права и формат package.json."
    );
    process.exitCode = 1;
}
