const fs = require('fs');
const { execSync } = require('child_process');

let out = '【IDEから監査官への報告：現物コード提出】\n監査官の指示に従い、現在位置にある対象ファイルの現物全文を提出します。\n\n';
out += '■ rag/src/answerer/prompt.js\n```javascript\n' + fs.readFileSync('rag/src/answerer/prompt.js', 'utf8') + '\n```\n\n';
out += '■ rag/src/answerer/answerer.js\n```javascript\n' + fs.readFileSync('rag/src/answerer/answerer.js', 'utf8') + '\n```\n\n';
out += '■ rag/server/app.js\n```javascript\n' + fs.readFileSync('rag/server/app.js', 'utf8') + '\n```\n\n';
out += '■ scripts/rag_eval/rag_eval_results.json (先頭100行抜粋)\n```json\n' + fs.readFileSync('scripts/rag_eval/rag_eval_results.json', 'utf8').split('\n').slice(0, 100).join('\n') + '\n```\n\n';
out += '以上です。全文確認後、次の指示（Event 9bの進行許可や追加指示）をお願いいたします。';

fs.writeFileSync('payload.txt', out);
execSync('cat payload.txt | pbcopy');
console.log('Payload created and copied to macOS clipboard successfully.');
