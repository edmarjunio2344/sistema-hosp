import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function runProcess(label, colorCode, scriptName) {
  const child = spawn(npmCmd, ['run', scriptName], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
  });

  const prefix = `\x1b[${colorCode}m[${label}]\x1b[0m `;
  child.stdout.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  child.stderr.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) process.stderr.write(`${prefix}${line}\n`);
    }
  });
  return child;
}

console.log('Iniciando API (http://localhost:3333) e Painel Web (http://localhost:5173)...');
const api = runProcess('API', '36', 'dev:api');
const web = runProcess('WEB', '35', 'dev:web');

function shutdown() {
  api.kill();
  web.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
