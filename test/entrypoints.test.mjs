import assert from "node:assert/strict";
import test from "node:test";
import {createOidcClient} from "@delayou/id-sdk/node";
import {connectDelayouAuth} from "@delayou/id-sdk/next";
import {SignInButton} from "@delayou/id-sdk/react";

test("the public package exposes its documented entry points", () => {
    assert.equal(typeof createOidcClient, "function");
    assert.equal(typeof connectDelayouAuth, "function");
    assert.equal(typeof SignInButton, "function");
    assert.ok(import.meta.resolve("@delayou/id-sdk/react/styles.css").endsWith("/react/styles.css"));
});
