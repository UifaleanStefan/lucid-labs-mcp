#!/bin/sh
# ON THE MAIN BOX, every hour (cron): how many posts went out per shop, platform and day → /opt/lucid-mcp/data/organic/results.json. Counts only.
docker exec lucid-social node -e '
const s=JSON.parse(require("fs").readFileSync("/app/state.json")),o={read_at:new Date().toISOString(),posted:{}},from=Date.now()-60*864e5;
for(const p of ["youtube","tiktok"])for(const b in s[p]||{}){const d={};let n=0,all=0;for(const x of Object.values((s[p][b]||{}).posted||{})){all++;const t=Date.parse(x.at);if(t>from){n++;const k=x.at.slice(0,10);d[k]=(d[k]||0)+1}}o.posted[p+" "+b]={all_time:all,last_60_days:n,last_days:Object.fromEntries(Object.entries(d).sort().slice(-7))}}
console.log(JSON.stringify(o))' > /opt/lucid-mcp/data/organic/.results.tmp && mv /opt/lucid-mcp/data/organic/.results.tmp /opt/lucid-mcp/data/organic/results.json
