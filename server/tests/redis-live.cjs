// Optional test against the project-local Redis instance.
const assert = require("node:assert/strict");
const { createClient } = require("redis");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
require("dotenv/config");
const { cachedJson, closeCache } = require("../dist/services/cache");
(async () => {
 const redis = createClient({url:process.env.REDIS_URL});
 redis.on("error",()=>{});
 await redis.connect();
 let reads=0;
 const key=randomUUID();
 const read=async()=>({reads:++reads});
 try {
   await cachedJson(key,read);
   await new Promise(r=>setTimeout(r,300));
   await cachedJson(key,read);
   const before=reads;
   await cachedJson(key,read);
   assert.equal(reads,before,"Redis hit bypasses reader");
   await cachedJson(key+"new-revision",read);
   assert.equal(reads,before+1);
   console.log("Live Redis hit and revision miss passed");
   await redis.sendCommand(["SHUTDOWN", "NOSAVE"]).catch(()=>{});
   await new Promise(r=>setTimeout(r,200));
   const offline=await cachedJson(key,read);
   assert.equal(offline.reads,reads);
   const dir=path.resolve("../.local/redis/Redis-8.12.2-Windows-x64-msys2");
   const proc=spawn(path.join(dir,"redis-server.exe"),["--bind","127.0.0.1","--port","6379","--save","","--appendonly","no"],{
     cwd:dir,detached:true,stdio:"ignore",windowsHide:true
   });
   proc.unref();
   await new Promise(r=>setTimeout(r,5500));
   await cachedJson(key,read);
   await new Promise(r=>setTimeout(r,300));
   await cachedJson(key,read);
   const recovered=reads;
   await cachedJson(key,read);
   assert.equal(reads,recovered,"Cache hits resume after restart");
   console.log("Live outage fallback and restart recovery passed");
 } finally {closeCache();redis.destroy();}
})().catch(e=>{console.error(e);process.exitCode=1});

