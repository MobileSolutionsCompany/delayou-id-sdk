#!/usr/bin/env node
import process from "node:process";
import {runTool, tools, serverVersion} from "./src/catalog.mjs";

const protocol = ["2025-11-25", "2025-06-18"];
const idValid = value => typeof value === "string" || (typeof value === "number" && Number.isSafeInteger(value));
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const errors = {
    "-32700": "Parse error",
    "-32600": "Invalid request",
    "-32601": "Method not found",
    "-32602": "Invalid parameters",
    "-32002": "Server not initialized",
};
const error = (id, code) => ({jsonrpc: "2.0", id, error: {code, message: errors[code]}});
const ok = (id, result) => ({jsonrpc: "2.0", id, result});
let selected;
let initialized = false;

function dispatch(input) {
    let request;
    try {
        request = JSON.parse(new TextDecoder("utf8", {fatal: true}).decode(input));
    } catch {
        return error(null, -32700);
    }
    if (!record(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string")
        return error(idValid(request?.id) ? request.id : null, -32600);
    if (!Object.hasOwn(request, "id")) {
        if (selected && request.method === "notifications/initialized") initialized = true;
        return;
    }
    const {id, method, params} = request;
    if (!idValid(id)) return error(null, -32600);
    if (method === "ping") return ok(id, {});
    if (method === "initialize") {
        if (selected) return error(id, -32600);
        if (
            !record(params) ||
            typeof params.protocolVersion !== "string" ||
            !record(params.capabilities) ||
            !record(params.clientInfo) ||
            typeof params.clientInfo.name !== "string" ||
            typeof params.clientInfo.version !== "string"
        )
            return error(id, -32602);
        selected = protocol.includes(params.protocolVersion) ? params.protocolVersion : protocol[0];
        return ok(id, {
            protocolVersion: selected,
            capabilities: {tools: {listChanged: false}},
            serverInfo: {name: "delayou-id", version: serverVersion},
            instructions:
                "Use get_integration_guide for a stack, then get_example for its templates. For a CLI check, pass its diagnostic code to explain_diagnostic.",
        });
    }
    if (!initialized) return error(id, -32002);
    if (method === "tools/list") {
        if (params !== undefined && (!record(params) || Object.keys(params).some(key => key !== "_meta")))
            return error(id, -32602);
        return ok(id, {tools});
    }
    if (method === "tools/call") {
        if (!record(params) || typeof params.name !== "string") return error(id, -32602);
        const result = runTool(params.name, params.arguments);
        return result.error ? error(id, result.error) : ok(id, result.result);
    }
    return error(id, -32601);
}

const maxLine = 65536;
let fragments = [],
    size = 0,
    overflow = false;
function complete() {
    const output = overflow ? error(null, -32700) : size ? dispatch(Buffer.concat(fragments, size)) : undefined;
    fragments = [];
    size = 0;
    overflow = false;
    return output;
}
function add(bytes) {
    if (overflow || !bytes.length) return;
    size += bytes.length;
    if (size > maxLine) {
        fragments = [];
        overflow = true;
    } else fragments.push(bytes);
}
async function write(output) {
    if (!output) return;
    await new Promise((resolve, reject) =>
        process.stdout.write(JSON.stringify(output) + "\n", cause => (cause ? reject(cause) : resolve()))
    );
}

if (process.argv.includes("--version")) console.log(serverVersion);
else {
    for await (const chunk of process.stdin) {
        let offset = 0;
        for (let end = chunk.indexOf(10, offset); end >= 0; end = chunk.indexOf(10, offset)) {
            add(chunk.subarray(offset, end));
            await write(complete());
            offset = end + 1;
        }
        add(chunk.subarray(offset));
    }
    await write(complete());
}
