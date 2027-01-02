/* r134 regression: floating Dashboard buttons (editor "⌂ Dashboard" + the outer
   "← Dashboard" overlay) and the "✨ AI — Build My Website" floating pill are
   REMOVED; the editor's Save & Preview / Claim / Download footer no longer
   sticks out when the panel is collapsed (footer hides on the slim rail), and
   the expand control is clearly visible while collapsed. */
const fs = require('fs');
const assert = require('assert');
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok - ' + name); }
  catch (e) { fail++; console.log('  FAIL - ' + name + ': ' + e.message); }
}
const repo = __dirname + '/..';
const editor = fs.readFileSync(repo + '/builder/editor.html', 'utf8');
const index = fs.readFileSync(repo + '/builder/index.html', 'utf8');
const app = fs.readFileSync(repo + '/builder/app.js', 'utf8');

console.log('r134: removed floating buttons');
t('no floating Dashboard button is created inside the editor', () => {
  assert(!editor.includes('dkInitDashboardBtn'));
  assert(!editor.includes("dk-dashboard-btn in-editor"));
  assert(!editor.includes("textContent = '\\u2302 Dashboard'"));
});
t('no outer "\u2190 Dashboard" overlay button on the editor iframe', () => {
  assert(!index.includes('id="editorBackToDashboard"'));
  assert(!app.includes('$("#editorBackToDashboard")'));
});
t('the top bar\u2019s Dashboard button still navigates (data-view wiring untouched)', () => {
  assert(index.includes('data-view="dashboard"'));
  assert(app.includes('$$("#[data-view]"') || app.includes('data-view]'));
});
t('the "AI \u2014 Build My Website" floating pill is gone', () => {
  assert(!editor.includes("dk-ai-builder-btn in-editor'"));
  assert(!editor.includes('dkAiBuilderBtn'));
  assert(!editor.includes('Build My Website\\u2014') && !editor.includes("AI \\u2014 Build My Website'"));
});

console.log('r134: collapsed editor panel');
t('footer (Save & Preview / Claim / Download) hides on the slim rail \u2014 no more sticking out', () => {
  assert(editor.includes('.studio-sidebar.dk-collapsed .studio-footer { display: none; }'));
});
t('the expand control is obvious while collapsed (accent style)', () => {
  assert(/\.studio-sidebar\.dk-collapsed #dkCollapseBtn \{[^}]*background: #6758df/.test(editor));
});
t('the collapse toggle + localStorage persistence still exist', () => {
  assert(editor.includes('id="dkCollapseBtn"'));
  assert(editor.includes("localStorage.getItem('dkEditorSidebarCollapsed')"));
});

console.log('r134: nothing else broke');
t('the wizard save path (dkWizardNiche fallback) is intact', () => {
  assert(editor.includes("window.dkWizardNiche || window.dkCanvasNiche || 'auto'"));
});
t('Save & Preview machinery still wired', () => {
  assert(editor.includes('Save & Preview Live Store'));
  assert(editor.includes("type: 'dokkanio-studio-save-preview'"));
});

console.log(`\nr134: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
