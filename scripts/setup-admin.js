import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const envPath=path.join(root,'.env');
const username=process.env.ADMIN_USERNAME||'kavisAdminJe';
const password=process.env.ADMIN_INITIAL_PASSWORD||crypto.randomBytes(18).toString('base64url');
const salt=crypto.randomBytes(16).toString('hex');
const hash=crypto.pbkdf2Sync(password,salt,310000,32,'sha256').toString('hex');
if(fs.existsSync(envPath)){
 console.error('An .env already exists. Back it up or remove it before regenerating credentials.');
 process.exit(1);
}
const extraEnv={
 ADMIN_NOTIFICATION_EMAIL:process.env.ADMIN_NOTIFICATION_EMAIL||'',
 RESEND_API_KEY:process.env.RESEND_API_KEY||'',
 RESEND_FROM:process.env.RESEND_FROM||''
};
const extraLines=Object.entries(extraEnv).map(([key,value])=>`${key}=${value}`).join('\n');
fs.writeFileSync(envPath,`ADMIN_USERNAME=${username}\nADMIN_PASSWORD_HASH=${salt}:${hash}\nNODE_ENV=development\nAPI_PORT=4174\n${extraLines}\n`,{mode:0o600});
try { fs.chmodSync(envPath,0o600); } catch { /* platform may not support POSIX permissions */ }
console.log('\nKAVIS ADMIN ACCOUNT CREATED\n-------------------------');
console.log(`Username: ${username}`);
if(process.env.ADMIN_INITIAL_PASSWORD) console.log('Password: set from ADMIN_INITIAL_PASSWORD environment variable (not shown).');
else console.log(`Password: ${password}`);
console.log('Credential file .env was created and must never be committed.\n');
