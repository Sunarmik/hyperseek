/** HyperSeek CLI init and setup router tests. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCli } from "../src/cli/index.mjs";

const bufferIo = () => {
  let stdout = "", stderr = "";
  return {
    io: {
      log: (...a) => { stdout += a.join(" ") + "\n"; },
      error: (...a) => { stderr += a.join(" ") + "\n"; },
    },
    out: () => stdout,
    err: () => stderr,
  };
};

test("CLI: init bootstraps configuration, index, and agent skills", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cli-init-"));
  try {
    fs.writeFileSync(path.join(dir, "index.js"), "export const hello = 'world';", "utf8");
    const buf = bufferIo();
    const result = await runCli(["init", "--root", dir], buf.io);
    assert.deepEqual(result, { command: "init", target: dir });
    assert.ok(fs.existsSync(path.join(dir, "hyperseek.config.json")));
    assert.ok(fs.existsSync(path.join(dir, "hyperseek.json")));
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "hseek-search", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(dir, ".agents", "agents", "hyperseek-navigator.md")));
    assert.ok(fs.existsSync(path.join(dir, "AGENTS.md")));
    const agentsText = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    assert.match(agentsText, /Subagent Guidance/);
    assert.match(agentsText, /hyperseek-navigator/);
    assert.match(buf.out(), /Initializing HyperSeek Onboarding Wizard/);
    assert.match(buf.out(), /Indexed \d+ files/);
    assert.match(buf.out(), /Installed 6 autonomous skills/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: setup alias initializes target directory positional", async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cli-init-"));
  const sub = path.join(parent, "subproject");
  fs.mkdirSync(sub, { recursive: true });
  try {
    fs.writeFileSync(path.join(sub, "app.ts"), "export function run() {}", "utf8");
    const buf = bufferIo();
    const result = await runCli(["setup", sub], buf.io);
    assert.deepEqual(result, { command: "init", target: sub });
    assert.ok(fs.existsSync(path.join(sub, "hyperseek.config.json")));
    assert.ok(fs.existsSync(path.join(sub, "hyperseek.json")));
    assert.ok(fs.existsSync(path.join(sub, ".agents", "skills", "hseek-explain", "SKILL.md")));
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("CLI: init rejects invalid numeric flags", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cli-init-"));
  try {
    const buf = bufferIo();
    const prev = process.exitCode;
    process.exitCode = 0;
    try {
      const res = await runCli(["init", "--root", dir, "--category-depth", "0"], buf.io);
      assert.strictEqual(res, undefined);
      assert.strictEqual(process.exitCode, 1);
      assert.match(buf.err(), /--category-depth must be an integer >= 1/);
    } finally {
      process.exitCode = prev;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: init is idempotent and does not duplicate orientation on repeated runs", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cli-init-idem-"));
  try {
    fs.writeFileSync(path.join(dir, "index.js"), "export const hello = 'world';", "utf8");
    const buf1 = bufferIo();
    await runCli(["init", "--root", dir], buf1.io);
    const buf2 = bufferIo();
    await runCli(["init", "--root", dir], buf2.io);

    const agentsContent = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    const matches = agentsContent.match(/Fast Workspace Orientation/g);
    assert.strictEqual(matches?.length, 1, "orientation section should only appear once");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("business stories get the same lookup-first guidance in each generated agent surface", async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hseek-guidance-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const buf=bufferIo();
  await runCli(["init","--root",dir],buf.io);
  const paths=["AGENTS.md",".cursor/rules/hyperseek.mdc",".github/copilot-instructions.md",
    ".agents/skills/hseek-search/SKILL.md",".agents/agents/hyperseek-navigator.md"];
  const read=file=>fs.readFileSync(path.join(dir,file),"utf8");
  for(const file of paths) {
    const body=read(file);
    assert.match(body,/hseek domain show --agent/,file);
    assert.match(body,/file and line separately/,file);
  }
  const doc=bufferIo();
  await runCli(["agent"],doc.io);
  assert.match(doc.out(),/hseek domain show --agent/);
  const custom="Do not overwrite this hseek policy.\n";
  fs.writeFileSync(path.join(dir,"AGENTS.md"),custom);
  await runCli(["init","--root",dir],buf.io);
  assert.equal(read("AGENTS.md"),custom);
});

test("init upgrades only unchanged generated guidance and leaves custom content intact",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hseek-upgrade-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const {DOMAIN_GUIDANCE}=await import("../src/templates.mjs");
  const init=()=>runCli(["init","--root",dir],bufferIo().io);
  await init();
  const paths=["AGENTS.md",".cursor/rules/hyperseek.mdc",".github/copilot-instructions.md",
    ".agents/skills/hseek-search/SKILL.md",".agents/agents/hyperseek-navigator.md"].map(f=>path.join(dir,f));
  const read=f=>fs.readFileSync(f,"utf8");
  const current=paths.map(read);
  for(const file of paths) fs.writeFileSync(file,read(file).replace(DOMAIN_GUIDANCE+"\n\n",""));
  await init();
  assert.deepEqual(paths.map(read),current);
  const custom=current[0].replace(DOMAIN_GUIDANCE+"\n\n","")+"\nAdditional team policy.\n";
  fs.writeFileSync(paths[0],custom);
  await init();
  assert.equal(read(paths[0]),custom);
});
