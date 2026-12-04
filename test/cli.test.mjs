import assert from "node:assert/strict";
import {mkdtemp, mkdir, writeFile, readFile, readdir, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {applyProject, inspectProject} from "../cli/src/project.mjs";
import {checkSettings} from "../cli/src/settings.mjs";

test("Vue and Svelte starters use the released SDK and preserve existing components", async t => {
    for (const stack of ["vue", "svelte"]) {
        const root = await mkdtemp(join(tmpdir(), "delayou-starter-"));
        t.after(() => rm(root, {recursive: true, force: true}));
        await writeFile(join(root, "package.json"), JSON.stringify({devDependencies: {[stack]: "*"}}));
        const first = await inspectProject(root);
        assert.equal(first.stack, stack);
        assert.deepEqual(await readdir(root), ["package.json"]);
        assert.ok(await applyProject(first));
        assert.match(await readFile(join(root, "delayou-integration.md"), "utf8"), /changeOrigin: false/);
        assert.ok((await inspectProject(root)).files.every(f => f.status === "unchanged"));
        const component = join(root, "src", "delayou", "DelayouProfile." + stack);
        await writeFile(component, (await readFile(component, "utf8")).replaceAll("\n", "\r\n"));
        assert.ok((await inspectProject(root)).files.every(f => f.status === "unchanged"));
        assert.match(await readFile(component, "utf8"), /\.\/profile\.js/);
        const deps = JSON.parse(await readFile(join(root, "delayou/package.json"), "utf8")).dependencies;
        assert.match(deps["@delayou/id-sdk"], /refs\/tags\/v0\.1\.0$/);
        await writeFile(component, "existing component");
        assert.equal(await applyProject(await inspectProject(root)), false);
        assert.equal(await readFile(component, "utf8"), "existing component");
        assert.equal((await checkSettings(root)).checks[0].code, "ENV_FILE");
        const env = (await readFile(join(root, "delayou/.env.example"), "utf8"))
            .replace("DELAYOU_ISSUER=", "DELAYOU_ISSUER=https://identity.example")
            .replace("DELAYOU_CLIENT_ID=", "DELAYOU_CLIENT_ID=app")
            .replace("DELAYOU_SESSION_KEY=", "DELAYOU_SESSION_KEY=" + "1".repeat(64));
        await writeFile(join(root, "delayou/.env.local"), env);
        const expected = {
            "callback-uri": "http://127.0.0.1:5173/auth/callback",
            "logout-uri": "http://127.0.0.1:5173/",
        };
        assert.ok((await checkSettings(root, expected)).checks.every(c => c.status === "passed"));
        const bad = await checkSettings(root, {...expected, "callback-uri": "http://127.0.0.1:3000/auth/callback"});
        assert.equal(bad.checks.find(c => c.code === "CALLBACK").status, "failed");
        assert.ok(!JSON.stringify(bad).includes("1".repeat(64)));
    }
});

test("Next.js keeps existing dynamic auth routes", async t => {
    const root = await mkdtemp(join(tmpdir(), "delayou-routes-"));
    t.after(() => rm(root, {recursive: true, force: true}));
    await mkdir(join(root, "src/app/auth/[action]"), {recursive: true});
    await writeFile(join(root, "src/app/auth/[action]/route.ts"), "// existing handler");
    assert.equal(await applyProject(await inspectProject(root, "next")), false);
    assert.deepEqual(await readdir(root), ["src"]);
});
