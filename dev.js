import { spawn } from 'node:child_process';
import process from 'node:process';
const api=spawn(process.execPath,['server.js'],{stdio:'inherit',env:process.env});
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit',env:process.env});
function stop(){api.kill('SIGTERM');vite.kill('SIGTERM')}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
api.on('exit',code=>{if(code!==0){vite.kill('SIGTERM');process.exit(code||1)}});
vite.on('exit',code=>{api.kill('SIGTERM');process.exit(code||0)});
