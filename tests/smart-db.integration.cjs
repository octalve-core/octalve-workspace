/* Run only against the named disposable CI PostgreSQL database, never production.
   Compiles actual service modules in memory so their Prisma queries are exercised. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { test } = require("node:test");
const url = new URL(process.env.DATABASE_URL || "postgresql://invalid");
if (process.env.SMART_TEST_DISPOSABLE_DB !== "1" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/smart_ci") {
  throw new Error("Integration tests require an explicitly disposable local smart_ci database.");
}
const source = path.resolve(__dirname, "../src");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (specifier, ...args) {
  if (specifier.startsWith("@/")) specifier = path.join(source, specifier.slice(2));
  return originalResolve.call(this, specifier, ...args);
};
require.extensions[".ts"] = function (mod, filename) {
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  mod._compile(compiled.outputText, filename);
};
const { prisma } = require("../src/lib/prisma.ts");
const { internalAction } = require("../src/lib/smart/internal.ts");
const { mutateSupport, readTicket, listSupport } = require("../src/lib/smart/support.ts");
test("real PostgreSQL: one-time handoff, visibility, assignment, scoped status, feedback, immutable index", async () => {
  const prefix = randomUUID();
  const actors = {
    client: { id: prefix+"-a", role: "CLIENT" },
    other: { id: prefix+"-b", role: "CLIENT" },
    staff: { id: prefix+"-s", role: "STAFF" },
    unassigned: { id: prefix+"-u", role: "STAFF" },
    admin: { id: prefix+"-x", role: "SUPER_ADMIN" },
  };
  const users=Object.values(actors);
  const version="b".repeat(64);
  const feedbackId=randomUUID();
  try {
    for (const a of users) await prisma.user.create({data:{id:a.id,role:a.role,name:a.role,email:a.id+"@example.invalid"}});
    const {code}=await internalAction({action:"handoff",category:"service"});
    const request={action:"redeem",code,consent:true,subject:"Synthetic support",message:"Synthetic question",requestId:randomUUID()};
    const [one,two]=await Promise.all([mutateSupport(actors.client,request),mutateSupport(actors.client,request)]);
    assert.equal(one.id,two.id);
    const id=one.id;
    await assert.rejects(mutateSupport(actors.other,{...request,requestId:randomUUID()}));
    assert.equal(await readTicket(actors.other,id,null),null);
    assert.equal(await readTicket(actors.staff,id,null),null);
    assert.equal((await listSupport(actors.other,null)).tickets.length,0);
    assert.equal(await mutateSupport(actors.client,{action:"assign",id,assignee:actors.staff.id}),null);
    await mutateSupport(actors.admin,{action:"assign",id,assignee:actors.staff.id});
    assert.equal(await readTicket(actors.unassigned,id,null),null);
    const note={action:"reply",id,messageId:randomUUID(),message:"Internal synthetic note",internal:true};
    await mutateSupport(actors.staff,note);
    await assert.rejects(mutateSupport(actors.client,{...note,messageId:randomUUID()}));
    assert.equal((await readTicket(actors.client,id,null)).messages.length,1);
    assert.equal((await readTicket(actors.staff,id,null)).messages.length,2);
    const reply={...note,messageId:randomUUID(),message:"Visible reply",internal:false};
    await mutateSupport(actors.staff,reply);
    await mutateSupport(actors.staff,reply);
    assert.equal((await readTicket(actors.client,id,null)).messages.length,2);
    await mutateSupport(actors.staff,{action:"status",id,status:"RESOLVED"});
    await mutateSupport(actors.client,{action:"status",id,status:"REOPENED"});
    assert.equal((await readTicket(actors.client,id,null)).status,"REOPENED");
    const v=Array(768).fill(0);v[0]=1;
    const other=Array(768).fill(0);other[1]=1;
    await internalAction({action:"index",version,model:"text-embedding-3-small",documents:[{id:"synthetic-doc-a",embedding:v},{id:"synthetic-doc-b",embedding:other}]});
    const {hits}=await internalAction({action:"search",version,model:"text-embedding-3-small",vector:v});
    assert.equal(hits[0].id,"synthetic-doc-a");
    assert.ok(hits[0].score>0.99);
    assert.equal((await internalAction({action:"search",version:"c".repeat(64),model:"text-embedding-3-small",vector:v})).hits.length,0);
    await internalAction({action:"feedback",id:feedbackId,version,rating:"helpful"});
    await internalAction({action:"feedback",id:feedbackId,version,rating:"incorrect"});
    const feedback=await prisma.$queryRaw`SELECT rating FROM octalve_smart.feedback WHERE id=${feedbackId}`;
    assert.deepEqual(feedback,[{rating:"helpful"}]);
  }finally{
    await prisma.$executeRaw`DELETE FROM octalve_smart.feedback WHERE id=${feedbackId}`;
    await prisma.$executeRaw`DELETE FROM octalve_smart.versions WHERE version=${version}`;
    await prisma.user.deleteMany({where:{id:{in:users.map(a=>a.id)}}});
    await prisma.$disconnect();
  }
});
