import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createPinia, setActivePinia, defineStore } from "pinia";
import { jwtDecode } from "jwt-decode";
import { watch, reactive } from "vue";

function load(file, stubs = {}) {
  const code = ts.transpileModule(readFileSync(new URL("../src/app/" + file + ".ts", import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  Function("require", "exports", code.outputText)(key => {
    assert(key in stubs, key);
    return stubs[key];
  }, exports);
  return exports;
}

const { confirmOrReadIssue, uncertainWrite, issueErrorMessage } = load("utils/issue-confirmation");
const state = (done) => ({ data: { data: { id: "wo", status_workflow: done ? "IN_PROGRESS" : "REVIEW", issue_confirmed: done } } });
const lost = { response: { status: 499 } };
assert(uncertainWrite(lost));
assert(uncertainWrite({ code: "ERR_CANCELED" }));
assert(!uncertainWrite({ response: { status: 400 } }));
assert.match(issueErrorMessage({ response: { data: { code: "ISSUE_QUANTITY_REQUIRED" } } }), /mayor que cero/);
for (const behavior of ["before", "after", "pending", "business", "unavailable"]) {
  let posts = 0, reads = 0;
  const api = {
    get: async path => {
      if (path.endsWith("/issue-documents")) return { data: ["doc"] };
      if (behavior === "unavailable") throw lost;
      reads++;
      return state(behavior === "before" || (behavior === "after" && posts === 1));
    },
    post: async () => {
      posts++;
      if (behavior === "business") throw { response: { status: 400 } };
      throw lost;
    },
  };
  if (["before", "after"].includes(behavior)) {
    assert.deepEqual((await confirmOrReadIssue(api, "wo")).data, ["doc"]);
  } else await assert.rejects(confirmOrReadIssue(api, "wo"));
  assert.equal(posts, ["before", "unavailable"].includes(behavior) ? 0 : 1);
  if (behavior === "business") assert.equal(reads, 1);
}

const storage = new Map();
globalThis.localStorage = {
  getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k),
};
setActivePinia(createPinia());
const { useAuthStore, LS_KEY } = load("stores/auth.store", { pinia: { defineStore }, "jwt-decode": { jwtDecode } });
const auth = useAuthStore();
storage.set(LS_KEY, JSON.stringify({ user: { id: "abc" }, accessToken: "old", expiresAt: Date.now() - 1 }));
auth.bootstrapFromStorage();
assert.equal(auth.accessToken, null);
const token = "x." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000) + 600 })).toString("base64url") + ".y";
auth.setSession({ accessToken: token, user: { id: "abc" }, tokenType: "Bearer" });
assert(auth.isAuthenticated);
storage.set(LS_KEY, JSON.stringify({ accessToken: "newer" }));
auth.logout();
assert.equal(JSON.parse(storage.get(LS_KEY)).accessToken, "newer");
auth.setSession({ accessToken: token, user: { id: "abc" }, tokenType: "Bearer" });
const sock = new EventEmitter();
const trace = [];
sock.connect = () => { trace.push("connect"); sock.connected = true; sock.emit("connect"); };
sock.disconnect = () => { trace.push("stop"); sock.connected = false; };
const { liveChannel, retryDelay } = load("utils/live-channel", {
  vue: { watch, reactive }, "socket.io-client": { io: () => sock },
  "@/app/http/api": { api: { get: async path => { trace.push(path); } } },
  "@/app/stores/auth.store": { useAuthStore },
});
assert.deepEqual([0,1,2,3,4,5,6].map(i => retryDelay(i, 1)), [1000,2000,4000,8000,16000,30000,30000]);
liveChannel("local", "kpi_inventory", () => trace.push("sync"));
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(trace, ["/kpi_inventory/live/ready", "connect", "sync"]);
sock.recovered = true;
sock.emit("connect");
assert.equal(trace.filter(v => v === "sync").length, 1);
sock.connected = false;
sock.emit("disconnect");
auth.logout();
await new Promise(resolve => setTimeout(resolve, 1150));
assert.equal(trace.at(-1), "stop");
assert.equal(trace.length, 4);
console.log("OK: egreso confirmado, 400, 499, sesión vencida, reingreso, cursor y desconexión.");
