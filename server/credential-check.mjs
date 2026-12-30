// Print only file identifiers and finding types. Never log a matching value.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const cwd=process.cwd();
const git=(args,input)=>execFileSync(process.env.HP_GIT||'git',['-c','safe.directory='+cwd.replaceAll('\\','/'),...args],{cwd,input,windowsHide:true,maxBuffer:96*1024*1024});
const forbidden=/(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|hydropip-growth-reporter.*\.json|hydropip-.*(?:farm|restore|autosave).*\.json|.*credentials.*\.json|.*\.(?:pem|key|p12|pfx|sqlite3?|db|dump|bak))$/i;
const rules=[
  ['private key',/-----BEGIN (?:ENCRYPTED |RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['github credential',/\b(?:gh[pousr]_[\w]{30,}|github_pat_[\w]{40,})\b/],
  ['cloud key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[\w-]{35}/],
  ['provider key',/\b(?:sk-(?:proj-)?|sk_live_|rnd_|xox[baprs]-)[\w-]{28,}/],
  ['embedded database credential',/(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql):\/\/[^/\s:]+:[^\s/$<>@]{12,}@/i],
  ['credential literal',/\b(?:PASSWORD|PIP_ADMIN_KEY|PIP_BRIDGE_SECRET|OPENAI_API_KEY|API_SECRET|CLIENT_SECRET)["']?\s*[:=]\s*["'][^"'$\s]{20,}["']/i]
];
const source=/\.(?:js|cjs|ts|mjs|jsx|tsx|py|yaml|yml|md|txt|env|conf|html|cs|ps1|xml|json|toml|sh|config|example)$/i;
const found=new Set();
function inspect(file,data){
  if(!data.includes(0)) {
    let code=data.toString('utf8');
    // Reviewed local QA fixtures only. Keep provider token patterns active.
    if(/(?:^| )server\/[-a-z]+-test\.js$/.test(file)){
      code=code.replace(/\b(PIP_ADMIN_KEY|PIP_BRIDGE_SECRET|OPENAI_API_KEY)\s*[:=]\s*["']([a-z0-9-]{20,40})["']/g,
        (line,key,val)=>/(?:test|fixture|fake|dummy|qa|smoke|example|local|^security-|disabled|-only$|-secret$)/.test(val) && !val.startsWith("sk-") ? key : line);
      if(file.endsWith('/database-tls-test.js'))code=code.replace(/postgres:\/\/[^@/]+@(?=db\.example\.test|localhost)/g,'postgres://');
    }
    for(const [kind,rule] of rules)if(rule.test(code))found.add(kind+' in '+file);
  }
}
function eligible(file){
  if(!file || /(?:^|\/)\.env\.example$/i.test(file))return false;
  if(forbidden.test(file)){found.add('restricted file '+file);return false}
  return source.test(file);
}
const files=git(['ls-files','-coz','--exclude-standard']).toString().split('\0').filter(eligible);
for(const f of files)if(fs.existsSync(f)&&fs.lstatSync(f).isFile())inspect(f,fs.readFileSync(f));
let count=0;
if(process.argv.includes('--history')){
  const objs=git(['rev-list','--objects','--all']).toString().trim().split('\n').map(row=>[row.split(' ')[0],row.slice(row.indexOf(' ')+1)]).filter(([,f])=>eligible(f));
  for(let i=0;i<objs.length;i+=16){
    const batch=objs.slice(i,i+16);
    const data=git(['cat-file','--batch'],batch.map(([id])=>id+'\n').join(''));
    let pos=0;
    for(const [id,f]of batch){
      const end=data.indexOf(10,pos);
      const [sha,type,size]=data.subarray(pos,end).toString().split(' ');
      if(sha!==id||!Number.isFinite(+size))throw Error('Cannot verify repository inventory');
      if(type==='blob'){inspect('history '+f,data.subarray(end+1,end+1+Number(size)));count++}
      pos=end+2+Number(size);
    }
  }
}
console.log(files.length,'source files,',count,'historical files,',found.size,'flags');
if(found.size){for(const f of [...found].slice(0,20))console.error(f);process.exitCode=1}
