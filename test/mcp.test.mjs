import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {test} from "node:test";

const entry = fileURLToPath(new URL("../mcp/bin.mjs", import.meta.url));
const request = (id, method, params) => ({jsonrpc: "2.0", id, method, params});
const initialize = protocolVersion => ({
    protocolVersion,
    clientInfo: {name: "stdio-fixture", version: "1.0.0"},
    capabilities: {},
});

test("stdio MCP serves only versioned static guidance", () => {
    const args = {version: "0.1.0", stack: "next"};
    const input =
        [
            request(1, "initialize", initialize("2025-06-18")),
            {jsonrpc: "2.0", method: "notifications/initialized"},
            request(2, "tools/list"),
            request(3, "tools/call", {name: "get_integration_guide", arguments: args}),
            request(4, "tools/call", {name: "get_example", arguments: args}),
            request(5, "tools/call", {name: "explain_diagnostic", arguments: {version: "0.1.0", code: "LOGOUT"}}),
            request(6, "tools/call", {name: "get_example", arguments: {...args, token: "should-not-leak"}}),
            request(7, "tools/call", {name: "get_example", arguments: {...args, stack: "../../.env"}}),
            request(8, "tools/call", {name: "get_example", arguments: {...args, version: "9999.0.0"}}),
            request(9, "read_file", {path: ".env"}),
        ]
            .map(line => JSON.stringify(line))
            .join("\n") + "\n";
    const child = spawnSync(process.execPath, [entry], {input, encoding: "utf8"});
    assert.equal(child.status, 0, child.stderr);
    assert.doesNotMatch(child.stdout, /should-not-leak|\.\.\//);
    const output = child.stdout
        .trim()
        .split("\n")
        .map(line => JSON.parse(line));
    assert.deepEqual(
        output.map(line => line.id),
        [1, 2, 3, 4, 5, 6, 7, 8, 9]
    );
    assert.equal(output[0].result.protocolVersion, "2025-06-18");
    assert.deepEqual(
        output[1].result.tools.map(tool => tool.name),
        ["get_integration_guide", "get_example", "explain_diagnostic"]
    );
    const entries = output.slice(2, 5).map(line => JSON.parse(line.result.content[0].text));
    assert.match(entries[0].sha256, /^[a-f0-9]{64}$/);
    assert.equal(new Set(entries.map(item => item.sha256)).size, 1);
    assert.equal(entries[1].path, "examples/next-app");
    assert.equal(entries[2].code, "LOGOUT");
    assert.deepEqual(
        output.slice(5).map(line => line.error.code),
        [-32602, -32602, -32602, -32601]
    );
});

test("stdio MCP negotiates versions and waits for initialization", () => {
    const input =
        [
            request(1, "initialize", initialize("unsupported")),
            request(2, "tools/list"),
            {jsonrpc: "2.0", method: "notifications/initialized"},
            request(3, "ping"),
            request(4, "tools/list"),
        ]
            .map(line => JSON.stringify(line))
            .join("\n") + "\n";
    const child = spawnSync(process.execPath, [entry], {input, encoding: "utf8"});
    assert.equal(child.status, 0, child.stderr);
    const responses = child.stdout
        .trim()
        .split("\n")
        .map(line => JSON.parse(line));
    assert.equal(responses[0].result.protocolVersion, "2025-11-25");
    assert.equal(responses[1].error.code, -32002);
    assert.deepEqual(responses[2].result, {});
    assert.equal(responses[3].result.tools.length, 3);
});

test("all stacks provide the same starter files as the CLI in an npm project", async t => {
    const {mkdtemp, writeFile, rm} = await import("node:fs/promises");
    const {tmpdir} = await import("node:os");
    const {join} = await import("node:path");
    const {inspectProject} = await import("#cli-project");
    const {tools, runTool} = await import("../mcp/src/catalog.mjs");
    const dir = await mkdtemp(join(tmpdir(), "mcp-plan-"));
    t.after(() => rm(dir, {recursive: true, force: true}));
    await writeFile(join(dir, "package.json"), JSON.stringify({packageManager: "npm@11.0.0"}));
    const version = "0.1.0";
    const names = tools.find(t => t.name === "get_example").inputSchema.properties.stack.enum;
    assert.deepEqual([...names].sort(), ["html", "next", "node", "oidc", "react", "svelte", "vue"]);
    for (const stack of names) {
        const {files} = await inspectProject(dir, stack);
        const {structuredContent: list} = runTool("get_example", {version, stack}).result;
        assert.deepEqual(
            list.files,
            files.map(f => f.path)
        );
        for (const {path: file, content} of files) {
            assert.equal(runTool("get_example", {version, stack, file}).result.structuredContent.content, content);
        }
        const {guide, commands} = runTool("get_integration_guide", {version, stack}).result.structuredContent;
        assert.equal(guide, files.find(f => f.path === "delayou-integration.md").content);
        assert.equal(commands.plan, "delayou plan --stack " + stack + " --diff");
    }
    for (const file of [".env.local", "src/delayou/DelayouProfile.vue"]) {
        assert.equal(runTool("get_example", {version, stack: "node", file}).error, -32602);
    }
    for (const code of [
        "CONFIG",
        "ENV_FILE",
        "ISSUER",
        "CLIENT_ID",
        "CALLBACK",
        "LOGOUT_URI",
        "REDIS_URL",
        "SESSION_KEY",
        "LOOPBACK",
        "LISTEN_PORT",
        "OIDC",
    ]) {
        assert.ok(runTool("explain_diagnostic", {version, code}).result.structuredContent.message);
    }
});
