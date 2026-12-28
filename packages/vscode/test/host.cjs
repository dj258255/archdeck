// Runs inside VS Code (test/app.mjs starts it on a copy of an example).
const vscode = require('vscode'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f) => { const t = Date.now(); while (Date.now() - t < 30000) { const v = await f(); if (v) { if (Date.now() - t > 5000) console.log(`slow (${Date.now() - t} ms): ${what}`); return v; } await wait(100); } throw new Error(`waited for: ${what}`); };
exports.run = async () => {
  const root = vscode.workspace.workspaceFolders[0].uri.fsPath, at = (...p) => vscode.Uri.file(path.join(root, ...p)), log = [];
  const ok = (s) => log.push(`ok ${s}`);
  const pause = async (name) => { if (!process.env.SHOTS) return; fs.writeFileSync(process.env.SHOTS + '/want', name); await until('shot', () => !fs.existsSync(process.env.SHOTS + '/want')); };
  try {
    const doc = await vscode.workspace.openTextDocument(at('diagrams', 'shop.dg'));
    assert.equal(doc.languageId, 'archdeck');
    await vscode.window.showTextDocument(doc);
    const ext = vscode.extensions.getExtension('archdeck.archdeck-vscode'), api = await ext.activate();
    await until('the picture by itself', () => api.state().open && api.state().figures.length && api.state().drawn);
    assert.equal(vscode.window.activeTextEditor.document.uri.path, doc.uri.path, 'the code keeps the cursor');
    assert.deepEqual(api.state().path, ['shop']);
    assert.ok(api.state().figures.includes('erd'), 'files in folders are read');
    ok('opens beside the code'); await wait(1200); await pause('open');
    if (process.env.CLICK && process.env.SHOTS) { await pause('click'); await until('a box open in place', () => api.state().at === 'shop+order'); ok('a click opens the box in place'); await wait(500); await pause('inside'); }
    const e = await vscode.window.showTextDocument(doc), end = doc.lineAt(doc.lineCount - 1).range.end;
    await e.edit((b) => b.insert(end, '\nnode extra "추가한 상자" view=nowhere\n'));
    const found = () => vscode.languages.getDiagnostics(doc.uri);
    await until('a problem on its line', () => found().some((d) => /unknown view nowhere/.test(d.message) && doc.lineAt(d.range.start.line).text.startsWith('node extra')));
    ok('problems while typing, unsaved'); await wait(800); await pause('typing');
    await vscode.commands.executeCommand('undo');
    await until('the problem goes', () => !found().length);
    await vscode.window.showTextDocument(at('diagrams', 'order', 'order.dg'));
    await until('follows the editor', () => api.state().path[0] === 'order');
    ok('follows the open file');
    const pdf = at('out.pdf');
    await vscode.commands.executeCommand('archdeck.pdf', at('diagrams', 'shop.dg'), pdf);
    assert.equal(fs.readFileSync(pdf.fsPath).subarray(0, 5).toString(), '%PDF-');
    ok(`pdf ${fs.statSync(pdf.fsPath).size} bytes`);
    const html = await vscode.commands.executeCommand('markdown.api.render', '# 제목\n\n```dg\nfig a "주문"\nnode x "결제"\nnode y "DB" view=other\nx -> y\n```\n\n```dg\nfig b\nnope\n```\n\n```js\n1\n```\n');
    assert.match(html, /<img class="archdeck-dark"/); assert.match(html, /<img class="archdeck-light" alt="[^"]*결제[^>]*data:image\/svg\+xml;base64/); assert.match(html, /role="alert"/); assert.match(html, /class="[^"]*js|<code/);
    ok('dg blocks in the Markdown preview');
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.commands.executeCommand('markdown.showPreview', at('note.md')); await wait(2500); await pause('markdown');
  } catch (e) { log.push(`NO ${e.stack}`); throw e; } finally { fs.writeFileSync(path.join(root, 'result.txt'), log.join('\n') + '\n'); }
};
