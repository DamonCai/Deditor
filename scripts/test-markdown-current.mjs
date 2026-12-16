import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React, { act } from 'react';
const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>', { url:'http://localhost', pretendToBeVisual:true });
for (const key of ['window','Window','document','Node','NodeFilter','HTMLElement','HTMLInputElement','HTMLButtonElement','HTMLDivElement','Element','Text','SVGElement','MutationObserver','DOMParser','DOMRect','Event','CustomEvent','localStorage']) Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true});
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
for (const key of ['addEventListener','removeEventListener','dispatchEvent','getComputedStyle','requestAnimationFrame','cancelAnimationFrame']) globalThis[key]=dom.window[key].bind(dom.window);
globalThis.ResizeObserver=class{observe(){} unobserve(){} disconnect(){}};
globalThis.IntersectionObserver=class{observe(){} unobserve(){} disconnect(){}};
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
window.Range.prototype.getClientRects=()=>[];
window.Range.prototype.getBoundingClientRect=()=>({left:0,right:0,top:0,bottom:0,width:0,height:0});
HTMLElement.prototype.scrollIntoView=function(){};
HTMLElement.prototype.scrollTo=function({top=0}){this.scrollTop=top;};
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
// React DOM must detect the installed DOM before choosing its input event implementation.
const {createRoot}=await import('react-dom/client');
const runtimeErrors=[];window.addEventListener('error',event=>runtimeErrors.push(event.error));
const output=path.resolve('node_modules/.cache/deditor-markdown-current.mjs');
fs.mkdirSync(path.dirname(output),{recursive:true});
const writes=[];let failed=false,persistedState='';
globalThis.mdInvoke=async(command,args)=>{
 if(command==='read_app_state')return persistedState;
 if(command==='write_app_state'){persistedState=args.content;return;}
 if(command==='write_text_file'){if(failed)throw new Error('generated disk failure');writes.push(args);}
 if(command==='read_text_file')return '';
};
const stubs={
 '@tauri-apps/api/core':'export const invoke=(...a)=>globalThis.mdInvoke(...a); export const convertFileSrc=p=>p; export const isTauri=()=>false;',
 '@tauri-apps/plugin-dialog':'export const save=async()=>"/generated/renamed.md"; export const open=async()=>null;',
 '@tauri-apps/plugin-opener':'export const openUrl=async()=>{}; export const openPath=async()=>{}; export const revealItemInDir=async()=>{};',
};
await build({stdin:{contents:`
export {default as Visual} from './src/components/MarkdownVisualEditor';
export {default as MarkdownToolbar} from './src/components/MarkdownToolbar';
export {default as VisualFrame} from './src/components/MarkdownVisualFrame';
export {default as EditorPane} from './src/components/EditorPane';
export {useEditorStore} from './src/store/editor';
export {getVisualEditor} from './src/lib/markdownVisualBridge';
export {getActiveView} from './src/lib/editorBridge';
export {markdownHistory} from './src/lib/markdownHistory';
export {saveFile} from './src/lib/fileio';
export {renderMarkdown} from './src/lib/markdown';
export {markdownDisplayHtml} from './src/lib/markdownDisplay';
export {SourceTreeCache} from './src/lib/markdownVisual/sourceTreeCache';
export {sourceTree,reuseStartupSourceTrees} from './src/lib/markdownVisual/document';
export {prepareSourceSyntax} from './src/lib/markdownVisual/sourceParser';
export {parseSourceSyntax} from './src/lib/markdownVisual/sourceSyntax';
export {plainCodePreview} from './src/lib/markdownVisual/plainCodePreview';
export {captureViewportAnchor,restoreViewportAnchor} from './src/lib/markdownVisual/viewportAnchor';
export {EditorView as CodeMirrorView} from '@codemirror/view';
export {outlineActiveIndex,outlineActiveIndexOrdered} from './src/lib/markdownOutline';
export {retainVisualTabs, VISUAL_OVERFLOW_BYTES, VISUAL_OVERFLOW_IDLE_MS} from './src/lib/retainedVisualTabs';
export {detectLang} from './src/lib/lang';
export {markdownSession} from './src/lib/markdownSession';
export {normalizeMarkdownFences} from './src/lib/markdownFence';
export {extractSymbols} from './src/lib/symbols';
export {PreviewScrollIndex} from './src/lib/previewScrollIndex';
export {MarkdownSearch} from './src/lib/markdownVisual/search';
export {bookmarkExtension, toggleBookmark, prevBookmark, nextBookmark} from './src/lib/bookmarks';
export {tableNextCell} from './src/lib/markdownTable';
export {EditorState as CodeMirrorState} from '@codemirror/state';
export {NodeSelection, TextSelection} from '@milkdown/kit/prose/state';
export {CellSelection} from '@milkdown/kit/prose/tables';
export {flushDocument} from './src/lib/documentFlush';
`,resolveDir:process.cwd()},outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',loader:{'.css':'empty'},plugins:[{name:'isolated-io',setup(b){
 b.onResolve({filter:/.*/},a=>/\.css(?:\?raw)?$/.test(a.path)?{path:'css',namespace:'stub'}:stubs[a.path]?{path:a.path,namespace:'stub'}:a.path.endsWith('/feedback')?{path:'feedback',namespace:'stub'}:undefined);
 b.onLoad({filter:/markdownVisual\/initialSourceTree\.ts$/},a=>({contents:fs.readFileSync(a.path,'utf8').replace('remark.parse = parse;', 'globalThis.mdVerifyInitialSyntax?.({remark, original, input, tree}); remark.parse = parse;'),loader:'ts'}));
 b.onLoad({filter:/MarkdownVisualEditor\.tsx$/},a=>({contents:fs.readFileSync(a.path,'utf8').replace('runtime.current = { session', 'globalThis.mdVerifyVisualView = view; runtime.current = { session'),loader:'tsx'}));
 b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path==='css'?'export default "";':a.path==='feedback'?'export const showError=async()=>{};':stubs[a.path],loader:'js'}));
}}],logLevel:'silent'});
const app=await import(pathToFileURL(output));
const store=app.useEditorStore, root=createRoot(document.getElementById('root'));
let mockClipboard='';
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>mockClipboard,writeText:async text=>{mockClipboard=text;}}});
const source='# Test\n\nOriginal paragraph\n\n+ [ ] todo\n\n[ref]: https://example.com\n';
store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:source,savedContent:source},{id:'b',filePath:'/generated/b.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'}],activeId:'a',language:'en',markdownMode:'visual',autoSave:'off'});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const render=async(readonly=false)=>{await act(async()=>{root.render(React.createElement(app.Visual,{tabId:'a',readonly,theme:store.getState().theme}));await pause(120);});};
const content=()=>store.getState().tabs.find(t=>t.id==='a').content;
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

// All paths/content are generated here; IPC never accesses user files or state.
const setSource = async value => {
 await act(async()=>store.getState().setContent(value,'a','command'));
 await render(false);
 assert.equal(content(),value);
 assert.ok(app.getVisualEditor()?.editable);
};
try {
 await test('Cmd+Shift+V pastes inline code, backslash code and equals without escaping',async()=>{
  const lines=[
   '`Cmd/Ctrl+P` 跨工作区模糊搜索文件（Goto Anything）',
   '`Cmd/Ctrl+Shift+P` 命令面板（搜所有命令并执行）',
   '`Cmd/Ctrl+R` 当前文件大纲跳转（Goto Symbol）',
   '`Cmd/Ctrl+Shift+F` 全工作区文本搜索（Find in Fil',
   '`Cmd/Ctrl+Alt+G` 跳到指定行',
   '`Cmd/Ctrl+,` 打开设置',
   '`Cmd/Ctrl+B` 开关左侧文件树',
   '`Cmd/Ctrl+K` 切换专注模式（隐藏所有 chrome）',
   '`Cmd/Ctrl+\\` 切换分屏（同一文件双视图）',
   '鼠标点 TabBar 切换标签；鼠标中键点标签 = 关闭',
  ];
  await setSource('');
  mockClipboard=lines.join('\n');
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  const expected=lines.join('\n\n');
  assert.equal(content(),expected);
  assert.ok(!content().includes('\\`Cmd')&&!content().includes('\\='));
  assert.deepEqual([...document.querySelectorAll('.ProseMirror code')].map(node=>node.textContent),
   ['Cmd/Ctrl+P','Cmd/Ctrl+Shift+P','Cmd/Ctrl+R','Cmd/Ctrl+Shift+F','Cmd/Ctrl+Alt+G','Cmd/Ctrl+,','Cmd/Ctrl+B','Cmd/Ctrl+K','Cmd/Ctrl+\\']);
  await act(async()=>app.markdownHistory());assert.equal(content(),'');
  await act(async()=>app.markdownHistory(true));assert.equal(content(),expected);
  await act(async()=>root.render(null));await render(false);
  assert.equal(content(),expected);
 });
 await test('Cmd+Shift+V keeps bare URLs clean and preserves bracketed autolinks and table cells',async()=>{
  await setSource('');
  mockClipboard='Channel portal: https://8.217.182.56:12281/';
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(),'Channel portal: https://8.217.182.56:12281/');
  await act(async()=>{app.getVisualEditor().navigate(1,1);await pause(30);});
  assert.equal(document.querySelector('.ProseMirror a')?.getAttribute('href'),'https://8.217.182.56:12281/');
  await act(async()=>{app.getVisualEditor().prefix('- ');await pause(30);});
  assert.equal(content(),'* Channel portal: https://8.217.182.56:12281/');
  await setSource('Link: <https://example.com>');
  await act(async()=>{app.getVisualEditor().prefix('- ');await pause(30);});
  assert.equal(content(),'* Link: <https://example.com>','explicit bracketed autolinks stay bracketed');
  await setSource('中文');
  await act(async()=>{app.getVisualEditor().navigate(1,1);await pause(20);});
  mockClipboard='https://8.217.182.56:12281/';
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(),'<https://8.217.182.56:12281/>中文','bare url before CJK falls back to autolink brackets');
  await setSource('| A | B |\n| --- | --- |\n| x | y |\n');
  await act(async()=>{app.getVisualEditor().navigate(3,3,{length:1});await pause(30);});
  mockClipboard='`Cmd+P`\thttps://8.217.182.56:12281/';
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.match(content(),/`Cmd\+P`\thttps:\/\/8\.217\.182\.56:12281\//);
  assert.ok(!content().includes('https\\://')&&!content().includes('\\`'));
 });
 await test('external rich HTML and plain paste do not emit <br /> spacer lines',async()=>{
  const plain=[
   'Admin URL: https://811.217.182.56:18081/',
   'Admin username: xxx-admin',
   'Admin password: xxx-xxx',
   '',
   'Channel portal: https://8.217.182.56:12281/',
   'Leader username: xx-xx',
   'Leader password: xxx',
   'App channel code: xx',
  ].join('\n');
  const expected=[
   'Admin URL: https://811.217.182.56:18081/',
   'Admin username: xxx-admin',
   'Admin password: xxx-xxx',
   'Channel portal: https://8.217.182.56:12281/',
   'Leader username: xx-xx',
   'Leader password: xxx',
   'App channel code: xx',
  ].join('\n\n');
  const htmlVariants=[
   ['p+p(br) spacers', [
    '<p>Admin URL: <a href="https://811.217.182.56:18081/">https://811.217.182.56:18081/</a></p><p><br></p>',
    '<p>Admin username: xxx-admin</p><p><br></p>',
    '<p>Admin password: xxx-xxx</p><p><br></p><p><br></p>',
    '<p>Channel portal: <a href="https://8.217.182.56:12281/">https://8.217.182.56:12281/</a></p><p><br></p>',
    '<p>Leader username: xx-xx</p><p><br></p>',
    '<p>Leader password: xxx</p><p><br></p>',
    '<p>App channel code: xx</p>',
   ].join('')],
   ['p+p(span(br)) spacers', [
    '<p><span>Admin URL: <a href="https://811.217.182.56:18081/">https://811.217.182.56:18081/</a></span></p><p><span><br></span></p>',
    '<p><span>Admin username: xxx-admin</span></p><p><span>&nbsp;</span></p>',
    '<p><span>Admin password: xxx-xxx</span></p><p><span><br></span></p><p><span><br></span></p>',
    '<p><span>Channel portal: <a href="https://8.217.182.56:12281/">https://8.217.182.56:12281/</a></span></p><p><span><br></span></p>',
    '<p><span>Leader username: xx-xx</span></p><p><span><br></span></p>',
    '<p><span>Leader password: xxx</span></p><p><span><br></span></p>',
    '<p><span>App channel code: xx</span></p>',
   ].join('')],
   ['inter-block br', [
    '<div>Admin URL: <a href="https://811.217.182.56:18081/">https://811.217.182.56:18081/</a></div><br>',
    '<div>Admin username: xxx-admin</div><br>',
    '<div>Admin password: xxx-xxx</div><br><br>',
    '<div>Channel portal: <a href="https://8.217.182.56:12281/">https://8.217.182.56:12281/</a></div><br>',
    '<div>Leader username: xx-xx</div><br>',
    '<div>Leader password: xxx</div><br>',
    '<div>App channel code: xx</div>',
   ].join('')],
   ['plain text Cmd+V', ''],
  ];
  for (const [label,html] of htmlVariants) {
   await setSource('');
   app.getVisualEditor().focus();
   await act(async()=>{
    const paste=new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(paste,'clipboardData',{value:{getData:type=>type==='text/html'?html:type==='text/plain'?plain:''}});
    document.querySelector('.ProseMirror').dispatchEvent(paste);
    await pause(50);
   });
   assert.equal(content(),expected,label);
   assert.ok(!content().includes('<br'),`${label} must not emit <br>`);
   await act(async()=>app.markdownHistory());assert.equal(content(),'',`${label} undo`);
  }
  await setSource('');
  mockClipboard=plain;
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(),expected,'Cmd+Shift+V credentials');
 });
 await test('clipboard cleanup preserves inline breaks, tables, pre blocks, and structured Markdown',async()=>{
  const pasteHtml=async html=>{
   await setSource('');
   app.getVisualEditor().focus();
   await act(async()=>{
    const paste=new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(paste,'clipboardData',{value:{getData:type=>type==='text/html'?html:type==='text/plain'?'fallback':''}});
    document.querySelector('.ProseMirror').dispatchEvent(paste);
    await pause(50);
   });
  };
  await pasteHtml('<p>Line 1<br>Line 2</p>');
  assert.equal(content(),'Line 1\\\nLine 2','intentional inline <br> stays intact');
  await pasteHtml('<pre><code>line 1\n\nline 2</code></pre>');
  assert.equal(content(),'```\nline 1\n\nline 2\n```','blank lines in <pre> stay intact');
  await pasteHtml('<table><tr><td>A</td><td></td></tr><tr><td>1</td><td>2</td></tr></table>');
  assert.match(content(),/\| A\s+\|\s+\|/);
  await setSource('');
  mockClipboard='```js\nconst a = 1;\nconst b = 2;\n```';
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(),'```js\nconst a = 1;\nconst b = 2;\n```','structured code fence via Cmd+Shift+V');
  await setSource('Start');
  await act(async()=>{app.getVisualEditor().navigate(1,6);await pause(20);});
  mockClipboard='\n`Next` line';
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(),'Start\n\n`Next` line','leading newline starts a new paragraph');
 });
 await test('horizontal paste & escape audit: neutral colors, VS Code prose, currency/tilde, table breaks, and middle Enter',async()=>{
  const pasteData=async data=>{
   app.getVisualEditor().focus();
   await act(async()=>{
    const paste=new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(paste,'clipboardData',{value:{getData:type=>data[type]??''}});
    document.querySelector('.ProseMirror').dispatchEvent(paste);
    await pause(50);
   });
  };
  await setSource('');
  await pasteData({
   'text/plain':'Admin URL: https://811.217.182.56:18081/\nImportant',
   'text/html':'<div><span style="color: rgb(31, 35, 40); background-color: transparent;">Admin URL: </span><a href="https://811.217.182.56:18081/" style="color: rgb(9, 105, 218);"> https://811.217.182.56:18081/ </a></div><div><span style="color: rgb(224, 49, 49); background-color: rgb(255, 255, 255);">Important</span></div>',
  });
  assert.equal(content(),'Admin URL: https://811.217.182.56:18081/\n\n<span style="color:#e03131">Important</span>','strips default page theme colors while keeping chromatic highlights as hex');
  await setSource('');
  await pasteData({
   'text/plain':'Dark',
   'text/html':'<p data-pm-slice="1 1 []"><span style="color: rgb(34, 34, 34);">Dark</span></p>',
  });
  assert.equal(content(),'<span style="color:#222222">Dark</span>','internal ProseMirror copy preserves grayscale palette as hex');
  await setSource('');
  await pasteData({
   'text/plain':'`Cmd/Ctrl+P` 搜索文件\nChannel portal: https://8.217.182.56:12281/',
   'vscode-editor-data':JSON.stringify({version:1,mode:'markdown'}),
   'text/html':'<div style="color:#d4d4d4;background:#1e1e1e">`Cmd/Ctrl+P` 搜索文件</div>',
  });
  assert.equal(content(),'`Cmd/Ctrl+P` 搜索文件\n\nChannel portal: https://8.217.182.56:12281/','VS Code markdown tab does not wrap in a code fence');
  await setSource('');
  await pasteData({
   'text/plain':'const x = 1;',
   'vscode-editor-data':JSON.stringify({version:1,mode:'typescript'}),
   'text/html':'<div>const x = 1;</div>',
  });
  assert.equal(content(),'```typescript\nconst x = 1;\n```','VS Code code tab still creates a fenced code block');
  await setSource('');
  mockClipboard='价格 $100，每月 $1.1–2.7 万，范围 1~2 天，约 ~50% 左右';
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(),'价格 $100，每月 $1.1–2.7 万，范围 1~2 天，约 ~50% 左右','currency dollars and lone range tildes stay unescaped');
  await setSource('| A | B |\n| --- | --- |\n| x | y |\n');
  await act(async()=>{app.getVisualEditor().navigate(3,3,{length:1});await pause(30);});
  await pasteData({'text/plain':'Line 1\nLine 2'});
  assert.match(content(),/\| Line 1<br>Line 2 \|/,'table cell plain multiline paste uses single <br>');
  assert.ok(!content().includes('<br><br>'));
  await setSource('Para 1\n\nPara 2');
  await act(async()=>{app.getVisualEditor().navigate(1,7);await pause(20);});
  await act(async()=>{document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true,cancelable:true}));await pause(20);});
  assert.equal(content(),'Para 1\n\nPara 2','Enter between paragraphs keeps source clean until content is typed');
  assert.equal(document.querySelectorAll('.ProseMirror p').length,3,'visual editor creates the editable empty paragraph');
  await act(async()=>{app.getVisualEditor().insert('Middle',false);await pause(20);});
  assert.equal(content(),'Para 1\n\nMiddle\n\nPara 2','typing into middle paragraph leaves exact single blank lines');
  await act(async()=>{app.markdownHistory();await pause(20);});
  assert.equal(content(),'Para 1\n\nPara 2');
  assert.equal(document.querySelectorAll('.ProseMirror p').length,3,'first undo removes Middle while retaining the empty paragraph');
  await act(async()=>{app.markdownHistory();await pause(20);});
  assert.equal(content(),'Para 1\n\nPara 2');
  assert.equal(document.querySelectorAll('.ProseMirror p').length,2,'second undo removes the visual-only empty paragraph');
  await act(async()=>{app.markdownHistory(true);await pause(20);});
  assert.equal(document.querySelectorAll('.ProseMirror p').length,3,'first redo restores the visual-only empty paragraph');
  await act(async()=>{app.markdownHistory(true);await pause(20);});
  assert.equal(content(),'Para 1\n\nMiddle\n\nPara 2','second redo restores Middle');
 });
 await test('dollar amounts among colored spans do not force the paragraph into source mode',async()=>{
  const fixture='<br />\r\n\r\n首期自建 **容量**，每月<font color="red">$1.1–2.7 万</font>，外采（$2.5 万/月）。<font color="red">待询价</font>。';
  await setSource(fixture);
  const paragraph=[...document.querySelectorAll('.ProseMirror p')].find(node=>node.textContent.startsWith('首期自建'));
  assert.ok(paragraph?.textContent.startsWith('首期自建'));
  assert.deepEqual([...paragraph.querySelectorAll('font')].map(node=>node.textContent),['$1.1–2.7 万','待询价']);
  assert.equal(paragraph.querySelector('strong')?.textContent,'容量');
  assert.equal(paragraph.querySelector('[data-type="math_inline"]'),null);
  const column=fixture.lastIndexOf('自建')-fixture.lastIndexOf('\n');
  await act(async()=>app.getVisualEditor().navigate(3,column,{length:2}));
  const paste=new Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(paste,'clipboardData',{value:{getData:type=>type==='text/plain'?'试点':''}});
  await act(async()=>paragraph.dispatchEvent(paste));
  assert.equal(content(),fixture.replace('自建','试点'));
  await act(async()=>app.markdownHistory());assert.equal(content(),fixture);
  await act(async()=>app.markdownHistory(true));assert.equal(content(),fixture.replace('自建','试点'));
 });
 await test('currency disambiguation keeps math, escaped dollars, and code intact',async()=>{
  const fixture='报价 $5 和 $10。公式 $2x+1$、$x$。`$3/$4`，转义 \\$6。\n\n$$\nx^2\n$$\n\n| 项目 | 内容 |\n| --- | --- |\n| 成本 | <font color="red">$9</font> 对比 $10 |\n';
  const ast=app.parseSourceSyntax(fixture);
  assert.deepEqual(ast.children[0].children.filter(node=>node.type==='inlineMath').map(node=>node.value),['2x+1','x']);
  assert.equal(ast.children[1].type,'math');
  await setSource(fixture);
  const editor=document.querySelector('.ProseMirror');
  assert.equal(editor.querySelector('.md-raw-block'),null);
  assert.equal(editor.querySelectorAll('[data-type="math_inline"]').length,2);
  assert.equal(editor.querySelector('p code')?.textContent,'$3/$4');
  assert.equal(editor.querySelector('td font')?.textContent,'$9');
  assert.equal(content(),fixture);
 });
 await test('Markdown cells with legacy font color remain directly editable',async()=>{
  const source='Before\r\n\r\n| Item | Status |\r\n| :--- | ---: |\r\n| Example | <font color="red">待确认</font> |\r\n\r\nAfter\r\n';
  await setSource(source);
  const editor=document.querySelector('.ProseMirror');
  const cell=()=>editor.querySelectorAll('td')[1];
  assert.ok(cell(),'inline color must not send the table to the block source editor');
  assert.equal(cell().closest('.md-raw-block'),null);
  assert.equal(cell().querySelector('font').getAttribute('color'),'red');
  await act(async()=>{cell().querySelector('font').firstChild.replaceData(0,1,'已');await pause(40);});
  assert.equal(cell().textContent,'已确认');
  assert.equal(cell().querySelector('font').getAttribute('color'),'red');
  assert.equal(content(),source.replace('待确认','已确认'));
  await act(async()=>app.markdownHistory());assert.equal(content(),source);
  await act(async()=>app.markdownHistory(true));assert.equal(content(),source.replace('待确认','已确认'));
  await act(async()=>root.render(null));await render();
  const reopened=document.querySelector('.ProseMirror td font');
  assert.equal(reopened?.textContent,'已确认');
  assert.equal(reopened.getAttribute('color'),'red');
  await act(async()=>app.getVisualEditor().navigate(5,source.split('\r\n')[4].indexOf('待确认')+1,{length:3}));
  const paste=new Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(paste,'clipboardData',{value:{getData:type=>type==='text/plain'?'复核中':''}});
  await act(async()=>document.querySelector('.ProseMirror').dispatchEvent(paste));
  assert.equal(content(),source.replace('待确认','复核中'),'plain text replacement retains the destination color and exact source');
 });
 await test('several HTML color spellings retain their appearance and source in tables',async()=>{
  const source='| Label | Status |\n| --- | --- |\n| A | <FONT COLOR="#FF0000">红色</FONT> |\n| B | <font color=blue>蓝色</font> |\n| C | <span style="color: red">红字</span> |\n';
  await setSource(source);
  const editor=document.querySelector('.ProseMirror');
  assert.equal(editor.querySelector('.md-raw-block'),null);
  assert.deepEqual([...editor.querySelectorAll('td font')].map(node=>[node.getAttribute('color'),node.textContent]),[['#FF0000','红色'],['blue','蓝色']]);
  assert.equal(editor.querySelector('td span[style]').style.color,'red');
  const cell=editor.querySelector('td p');
  await act(async()=>{cell.firstChild.replaceData(0,1,'Updated');await pause(40);});
  assert.equal(content(),source.replace('| A |','| Updated |'));
 });
 await test('mixed inline formatting, line breaks, and references stay in an editable table',async()=>{
  const source='| Item | Details |\n| --- | --- |\n| Example | **Strong** <kbd>Ctrl</kbd><br />[Link][ref] and `value` |\n\n[ref]: https://example.com\n';
  await setSource(source);
  const editor=document.querySelector('.ProseMirror');
  const cell=editor.querySelectorAll('td')[1];
  assert.ok(cell?.querySelector('strong'));
  assert.equal(cell.querySelector('kbd')?.textContent,'Ctrl');
  assert.ok(cell.querySelector('br'));
  assert.equal(cell.querySelector('a')?.getAttribute('href'),'https://example.com');
  assert.equal(cell.querySelector('code')?.textContent,'value');
  assert.equal(content(),source);
 });
 await test('HTML blocks and unsupported cell HTML preserve the source editor fallback',async()=>{
  const cases=[
   '<table><tr><th>Name</th></tr><tr><td>Example</td></tr></table>\n',
   '| Item | Note |\n| --- | --- |\n| Example | Inline <!-- Keep comment --> note |\n',
   '| Item | Media |\n| --- | --- |\n| Example | <img src="./sample.png" width="24" alt="sample"> |\n',
   '| Item | Interactive |\n| --- | --- |\n| Example | <input value="example"> |\n',
  ];
  for(const source of cases){
   await setSource(source);
   assert.ok(document.querySelector('.ProseMirror .md-raw-block'));
   assert.equal(content(),source);
  }
 });
 await test('toolbar insertion puts the caret in an editable table cell',async()=>{
  const source='Before\n\n```text\nkeep this code\n```\n\nAfter\n';
  await setSource(source);
  await act(async()=>{root.render(React.createElement(React.Fragment,null,
   React.createElement(app.MarkdownToolbar),React.createElement(app.Visual,{tabId:'a',theme:'light'})));await pause(150);});
  await act(async()=>app.getVisualEditor().navigate(1,7));
  await act(async()=>document.querySelector('button[aria-label="Table"]').click());
  const dialog=document.querySelector('[role="dialog"]');assert.ok(dialog);
  await act(async()=>dialog.querySelector('button[type="submit"]').click());
  assert.ok(!document.querySelector('[role="dialog"]'));
  const editor=document.querySelector('.ProseMirror');
  assert.equal(document.activeElement,editor);
  assert.ok(editor.querySelector('th'));
  assert.ok(app.getVisualEditor().clipboard().tsv,'caret is inside the new table');
  assert.equal(app.getVisualEditor().selected,'Column 1');
  await act(async()=>app.getVisualEditor().insert('填入单元格',false));
  assert.equal(editor.querySelector('th').textContent,'填入单元格');
  await act(async()=>editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true})));
  await act(async()=>app.getVisualEditor().insert('Next',false));
  assert.equal(editor.querySelectorAll('th')[1].textContent,'Next');
  assert.match(content(),/```text\nkeep this code\n```/);
  await act(async()=>root.render(null));
 });
 await test('a fenced pipe table can be explicitly converted and undone',async()=>{
  const table='| **名字** | 值 |\n| :--- | ---: |\n| 左 \\| 右 | 1 |';
  const neighboringCode='```text\ncommand | output\n```';
  const original=`# Before\n\n\`\`\`markdown\n${table}\n\`\`\`\n\n${neighboringCode}\n`;
  await setSource(original);
  const editor=document.querySelector('.ProseMirror');
  const conversion=()=>[...editor.querySelectorAll('.md-code-bar button')].filter(button=>button.textContent==='Convert to editable table');
  assert.equal(conversion().length,1);
  assert.equal(content(),original,'opening the document does not remove an authored fence');
  await act(async()=>conversion()[0].click());
  assert.equal(editor.querySelector('th strong').textContent,'名字');
  assert.equal(editor.querySelector('td').textContent,'左 | 右');
  assert.ok(app.getVisualEditor().clipboard().tsv);
  assert.ok(content().endsWith(neighboringCode+'\n'));
  assert.doesNotMatch(content(),/```markdown/);
  const converted=content();
  await act(async()=>app.markdownHistory());assert.equal(content(),original);
  await act(async()=>app.markdownHistory(true));assert.equal(content(),converted);
 });
 await test('code examples and read-only documents have no table conversion action',async()=>{
  const valid='| A | B |\n| --- | --- |\n| 1 | 2 |';
  const cases=[`\`\`\`js\n${valid}\n\`\`\``,`\`\`\`md\n${valid}\n\nOther text\n\`\`\``,`\`\`\`md\n${valid} excess |\n\`\`\``];
  await setSource(cases.join('\n\n')+'\n');
  assert.equal([...document.querySelectorAll('.md-code-bar')].filter(bar=>bar.textContent.includes('Convert to editable table')).length,0);
  await setSource(`\`\`\`md\n${valid}\n\`\`\`\n`);
  await render(true);
  assert.ok(!document.querySelector('.md-code-bar').textContent.includes('Convert to editable table'));
 });
 await test('reading search opens inside an isolated document',async()=>{
  await setSource('# Generated frame\n\nAlpha Alpha\n');
  await act(async()=>{root.render(React.createElement(app.VisualFrame,{active:true},React.createElement(app.Visual,{tabId:'a',theme:'light'})));await pause(200);});
  const owner=document.querySelector('iframe').contentDocument;
  owner.defaultView.HTMLElement.prototype.scrollTo=HTMLElement.prototype.scrollTo;
  owner.defaultView.Range.prototype.getClientRects=window.Range.prototype.getClientRects;
  owner.defaultView.Range.prototype.getBoundingClientRect=window.Range.prototype.getBoundingClientRect;
  assert.ok(owner.querySelector('.ProseMirror'));
  await act(async()=>{owner.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'f',metaKey:true,bubbles:true,cancelable:true}));await pause(50);});
  assert.ok(owner.querySelector('.cm-search'));
  try {
   const input=owner.querySelector('input[name="search"]');
   await act(async()=>{input.value='Alpha';input.dispatchEvent(new owner.defaultView.Event('input',{bubbles:true}));await pause(20);});
   assert.equal(owner.querySelector('[role="search"] [role="status"]').textContent,'1 / 2');
   await act(async()=>input.dispatchEvent(new owner.defaultView.KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true,cancelable:true})));
   assert.equal(owner.querySelector('[role="search"] [role="status"]').textContent,'2 / 2');
  } finally {await act(async()=>owner.querySelector('button[name="close"]').click());}
  assert.equal(owner.querySelector('.cm-search'),null);
  await act(async()=>root.render(null));
 });
 for (const [theme,readonly] of [['light',false],['dark',false],['light',true],['dark',true]]) await test(`reading Command+F search: ${theme}, readonly=${readonly}`,async()=>{
  store.setState({theme});
  const original='# Generated search\n\nAlpha beta Alpha\n';
  await setSource(original);await render(readonly);
  const key=async(target,key,options={})=>act(async()=>{target.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));await pause(30);});
  await key(document.querySelector('.ProseMirror'),'f',{metaKey:true});
  const panel=document.querySelector('.cm-search');assert.ok(panel,'search opens without unmounting the document');
  const input=panel.querySelector('input[name="search"]');assert.equal(document.activeElement,input);
  assert.ok(document.querySelector('.ProseMirror'));
  assert.equal(!!panel.querySelector('input[name="replace"]'),!readonly);
  await act(async()=>{input.value='Alpha';input.dispatchEvent(new Event('input',{bubbles:true}));await pause(30);});
  assert.equal(document.querySelector('[role="search"] [role="status"]').textContent,'1 / 2');
  await key(input,'Enter');
  assert.equal(document.querySelector('[role="search"] [role="status"]').textContent,'2 / 2');
  await key(input,'Enter',{shiftKey:true});
  assert.equal(document.querySelector('[role="search"] [role="status"]').textContent,'1 / 2');
  await key(input,'Escape');assert.equal(document.querySelector('.cm-search'),null);
  assert.equal(content(),original,'search leaves source intact');
  await key(document.querySelector('.ProseMirror'),'f',{ctrlKey:true});
  assert.ok(document.querySelector('.cm-search'),'Ctrl+F can reopen the panel');
  await key(document.querySelector('.cm-search input'),'Escape');
 });
 await test('source worker success, startup failure, invalid message and timeout all release requests',async()=>{
  const previous=globalThis.Worker, timeout=globalThis.setTimeout;
  const source='x'.repeat(50*1024);
  let instance, mode='success';
  globalThis.Worker=class {
   constructor(){instance=this;this.terminated=false;}
   postMessage({id}) {
    if(mode==='throw')throw Error('generated worker failure');
    queueMicrotask(()=>{
     if(mode==='success')this.onmessage?.({data:{id,tree:{type:'root',children:[]}}});
     else if(mode==='invalid')this.onmessageerror?.({});
    });
   }
   terminate(){this.terminated=true;}
  };
  try {
   assert.deepEqual(await app.prepareSourceSyntax(source),{type:'root',children:[]});
   instance.onerror({preventDefault(){}});
   assert.ok(instance.terminated);
   mode='throw';assert.equal(await app.prepareSourceSyntax(source),undefined);assert.ok(instance.terminated);
   mode='invalid';assert.equal(await app.prepareSourceSyntax(source),undefined);assert.ok(instance.terminated);
   mode='timeout';
   globalThis.setTimeout=(fn,ms,...args)=>timeout(fn,ms===1500?0:ms,...args);
   assert.equal(await app.prepareSourceSyntax(source),undefined);assert.ok(instance.terminated);
  } finally {globalThis.Worker=previous;globalThis.setTimeout=timeout;}
 });
 await test('startup parser reuse isolates transforms and releases on success and rejection',async()=>{
  const cache=new app.SourceTreeCache(), source='x'.repeat(50*1024);
  let parses=0;
  const parse=()=>{parses++;return {children:[{value:'original',position:{start:{offset:0}}}]};};
  await cache.during(async()=>{
   const first=cache.read(source,parse); first.children[0].value='changed'; first.children[0].position.start.offset=5;
   assert.deepEqual(cache.read(source,parse),{children:[{value:'original',position:{start:{offset:0}}}]});
   assert.equal(parses,1);
  });
  cache.read(source,parse); assert.equal(parses,2,'startup cache is released');
  await assert.rejects(cache.during(async()=>{cache.read(source,parse);throw Error('generated initialization failure');}),/generated/);
  cache.read(source,parse); assert.equal(parses,4,'failed startup releases cache');
  await cache.during(async()=>{
   for(const suffix of ['a','b','c','a'])cache.read(source+suffix,parse);
   assert.equal(parses,8,'bounded cache evicts the oldest source');
  });
  const concurrent=new app.SourceTreeCache(); let runs=0, finish;
  const blocked=new Promise(resolve=>{finish=resolve;});
  const pending=concurrent.during(async()=>{concurrent.read(source,()=>++runs);await blocked;});
  await concurrent.during(async()=>assert.equal(concurrent.read(source,()=>++runs),1));
  assert.equal(runs,1,'overlapping initialization shares one source');
  finish();await pending;
  concurrent.read(source,()=>++runs);assert.equal(runs,2,'last initialization releases cache');
  await concurrent.during(async()=>{
   concurrent.seed(source,{value:'prepared'});
   assert.deepEqual(concurrent.read(source,()=>{throw Error('seed was not reused');}),{value:'prepared'});
  });
  const full='# Source\r\n\r\n'+('中文 &copy; **strong** $x_1$ [link][ref]\r\n\r\n| 标题 | Value |\r\n| --- | --- |\r\n| **中文** | code |\r\n\r\n<details><summary>Details</summary>Body</details>\r\n\r\n').repeat(500)+'[ref]: https://example.com\r\n';
  const expected=app.sourceTree(full);
  await app.reuseStartupSourceTrees(async()=>{
   const first=app.sourceTree(full); assert.deepEqual(first,expected);
   first.children.length=0;
   assert.deepEqual(app.sourceTree(full),expected,'full Markdown AST and offsets are preserved');
  });
 });
 await test('visual cache respects pane budgets, expiry, close and media exclusions',async()=>{
  const ids=Array.from({length:12},(_,i)=>String(i));
  const costs=new Map(ids.filter(id=>id!=='1').map(id=>[id,app.VISUAL_OVERFLOW_BYTES/4]));
  const retain=(visits,active,live=ids,now=10,panes=1,enabled=true)=>app.retainVisualTabs(visits,active,live,costs,now,panes,enabled);
  const visits=ids.reduce((old,id,i)=>retain(old,id,ids,i),[]);
  assert.deepEqual(visits.filter(v=>v.extra).map(v=>v.id),['0','2','3']);
  assert.deepEqual(retain(visits,'11',ids,10,2).filter(v=>v.extra).map(v=>v.id),['2','3']);
  assert.deepEqual(retain(visits,null,['0','2','3','11']).map(v=>[v.id,!!v.extra]),[['0',true],['2',true],['3',true],['11',false]]);
  assert.deepEqual(retain(visits,'11',ids,app.VISUAL_OVERFLOW_IDLE_MS+11).map(v=>v.id),ids.slice(4));
  assert.deepEqual(retain(visits,'11',ids,10,1,false).map(v=>v.id),ids.slice(4));
 });
 await test('ordered outline lookup matches the original scan with logarithmic geometry reads',async()=>{
  for(const count of [0,1,2,3,16,101,1000]) {
   const offsets=Array.from({length:count},(_,i)=>Math.floor(i/2)*137-40);
   for(const height of [40,80,800])for(let top=0;top<Math.max(100,count*80);top+=53) {
    let reads=0;
    assert.equal(app.outlineActiveIndexOrdered(count,i=>{reads++;return offsets[i];},top,height,count*150),app.outlineActiveIndex(offsets,top,height,count*150));
    assert.ok(reads<=Math.ceil(Math.log2(count+1))+1);
   }
  }
 });
 await test('viewport tables preserve full source, keyboard targets, clipboard and history',async()=>{
  const oldObserver=window.IntersectionObserver;const observers=[];
  window.IntersectionObserver=class {
   constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}
   observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.targets.clear();}
  };
  const fixture='# Generated tables\n\n'+Array.from({length:100},(_,i)=>
   '## Section '+i+'\n\n| Name | Value |\n| --- | --- |\n| Row '+i+' | '+('generated **text** 中文 '.repeat(23))+' |\n\n').join('');
  assert.ok(fixture.length>=48*1024);
  try {
   await act(async()=>{root.render(null);await pause(160);});
   store.setState({tabs:[{id:'a',filePath:'/generated/viewport.md',content:fixture,savedContent:fixture}],activeId:'a',markdownMode:'visual'});
   await render(false);
   const editor=document.querySelector('.ProseMirror');
   assert.ok(editor.querySelectorAll('[data-deditor-table-pending]').length>=90);
   assert.equal(content(),fixture);
   const target=editor.querySelectorAll('[data-deditor-table-pending]')[60];
   await act(async()=>{observers.at(-1).callback([{target,isIntersecting:true}]);await pause(60);});
   assert.ok(!target.isConnected);
   assert.equal(content(),fixture,'materialization is not a document edit');
   const lines=fixture.split('\n');const row=lines.findIndex(line=>line.startsWith('| Row 90'));
   await act(async()=>{app.getVisualEditor().navigate(row+1,5);await pause(60);});
   assert.equal(content(),fixture,'navigation does not change source');
   app.getVisualEditor().focus();
   editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'a',keyCode:65,ctrlKey:true,bubbles:true,cancelable:true}));
   assert.ok(app.getVisualEditor().clipboard().text.includes('Row 99'));
   await act(async()=>editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Backspace',keyCode:8,bubbles:true,cancelable:true})));
   assert.equal(content().trim(),'');
   await act(async()=>{app.markdownHistory();await pause(100);});assert.equal(content(),fixture);
   await act(async()=>{store.setState({markdownSettings:{...store.getState().markdownSettings,customCss:'h2 { color: red; }'}});});
   await act(async()=>{await pause(100);});
   assert.equal(document.querySelectorAll('[data-deditor-table-pending]').length,0,'custom CSS materializes the full view');
   assert.equal(content(),fixture);
  } finally {
   await act(async()=>{root.render(null);await pause(160);});
   assert.ok(observers.every(observer=>observer.targets.size===0),'destroy releases every observed table');
   window.IntersectionObserver=oldObserver;
   store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:source,savedContent:source},{id:'b',filePath:'/generated/b.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'}],activeId:'a',markdownSettings:{...store.getState().markdownSettings,customCss:''}});
  }
 });
 await test('viewport anchors survive rebuilt estimates without moving the visible block',async()=>{
  const scroll=document.createElement('div'), editor=document.createElement('div'), first=document.createElement('p'), block=document.createElement('p');
  editor.append(first,block);scroll.append(editor);document.body.append(scroll);
  let absoluteTop=570, materialized=false;
  scroll.scrollTop=500;
  scroll.getBoundingClientRect=()=>({top:100,left:0,width:800});
  block.getBoundingClientRect=()=>({top:absoluteTop-scroll.scrollTop});
  const original=document.elementFromPoint;
  document.elementFromPoint=()=>block;
  const view={dom:editor,state:{doc:{content:{size:100}}},posAtDOM:(_dom,index)=>index*20,nodeDOM:pos=>pos===20?block:null};
  try {
   const anchor=app.captureViewportAnchor(view,scroll);
   assert.deepEqual(anchor,{pos:20,offset:-30});
   assert.ok(app.restoreViewportAnchor(view,scroll,anchor,pos=>{assert.equal(pos,20);materialized=true;absoluteTop=1000;}));
   assert.ok(materialized);
   assert.equal(block.getBoundingClientRect().top,70);
   assert.equal(scroll.scrollTop,930);
   assert.equal(app.restoreViewportAnchor(view,scroll,{pos:100,offset:0},()=>{throw Error('invalid anchor must not create a view');}),false);
   scroll.scrollTop=0;assert.equal(app.captureViewportAnchor(view,scroll),undefined);
  } finally {document.elementFromPoint=original;scroll.remove();}
 });
 await test('viewport prose preserves source, nested lists, navigation, selection and history',async()=>{
  const oldObserver=window.IntersectionObserver, observers=[];
  window.IntersectionObserver=class {
   constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}
   observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.targets.clear();}
  };
  const fixture='# Generated prose\n\n'+Array.from({length:100},(_,i)=>'## Section '+i+'\n\nParagraph '+i+': '+('**中文正文** with `literal code` and [link](https://example.com) '.repeat(15))+'\n\n- Outer '+i+' **bold**\n  - Nested '+i+'\n- [ ] Task '+i+'\n\n> Quote '+i+' '+('generated text '.repeat(12))+'\n\n').join('')+'- ![Generated](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7)\n\n<details><summary>Generated HTML</summary>Full details</details>\n';
  try {
   await act(async()=>{root.render(null);await pause(160);});
   store.setState({tabs:[{id:'a',filePath:'/generated/prose-viewport.md',content:fixture,savedContent:fixture}],activeId:'a',markdownMode:'visual'});
   await render(false);
   const editor=document.querySelector('.ProseMirror');
   assert.ok(editor.querySelectorAll('[data-deditor-text-pending]').length>250);
   assert.equal(content(),fixture);
   assert.equal(editor.querySelectorAll('h2')[99].textContent,'','offscreen headings keep their source/model without shaping text');
   const headingLine=fixture.split('\n').findIndex(line=>line==='## Section 99')+1;
   await act(async()=>{app.getVisualEditor().navigate(headingLine,5);await pause(60);});
   assert.equal(editor.querySelectorAll('h2')[99].textContent,'Section 99');
   assert.ok(editor.querySelector('img'),'image list stays eager');
   assert.ok(editor.querySelector('details'),'authored HTML stays eager');
   const target=[...editor.querySelectorAll('[data-deditor-text-pending]')].find(element=>element.tagName==='UL');
   await act(async()=>{observers.at(-1).callback([{target,isIntersecting:true}]);await pause(60);});
   assert.ok(!target.isConnected,'observer replaces a pending list with complete controls');
   assert.equal(content(),fixture);
   const line=fixture.split('\n').findIndex(line=>line.startsWith('Paragraph 90:'))+1;
   await act(async()=>{app.getVisualEditor().navigate(line,15);await pause(60);});
   assert.ok([...editor.querySelectorAll('p')].some(element=>element.textContent.startsWith('Paragraph 90:')),'navigation synchronously reveals the destination');
   await act(async()=>app.getVisualEditor().navigate(1,3));
   app.getVisualEditor().focus();
   editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'a',keyCode:65,ctrlKey:true,bubbles:true,cancelable:true}));
   assert.ok(app.getVisualEditor().clipboard().text.includes('Paragraph 99:'));
   await act(async()=>editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Backspace',keyCode:8,bubbles:true,cancelable:true})));
   assert.equal(content().trim(),'');
   await act(async()=>{app.markdownHistory();await pause(100);});assert.equal(content(),fixture);
   await act(async()=>{store.setState({markdownSettings:{...store.getState().markdownSettings,customCss:'p { color: red; }'}});});
   await act(async()=>pause(100));
   assert.equal(editor.querySelectorAll('[data-deditor-text-pending]').length,0);
   assert.equal(content(),fixture);
   const changed=fixture+'\nNew styled paragraph '+('text '.repeat(120))+'\n';
   await act(async()=>{store.getState().setContent(changed,'a','source');await pause(60);});
   assert.equal(editor.querySelectorAll('[data-deditor-text-pending]').length,0,'new styled blocks also stay eager');
   assert.equal(content(),changed);
  } finally {
   await act(async()=>{root.render(null);await pause(160);});
   assert.ok(observers.every(observer=>observer.targets.size===0));
   window.IntersectionObserver=oldObserver;
   store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:source,savedContent:source},{id:'b',filePath:'/generated/b.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'}],activeId:'a',markdownSettings:{...store.getState().markdownSettings,customCss:''}});
  }
 });
 await test('viewport inline math preserves formulas, equation anchors and history',async()=>{
  const oldObserver=window.IntersectionObserver, observers=[];
  window.IntersectionObserver=class {
   constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}
   observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.targets.clear();}
  };
  const fixture='# Generated math\n\n'+Array.from({length:100},(_,i)=>
   'Paragraph '+i+' '+('generated text '.repeat(40))+'$x_{'+i+'}^2$\n\n| Formula | Value |\n| --- | --- |\n| $y_{'+i+'}$ | generated |\n\n').join('')+
   'Equation $z\\label{generated-equation}$\n\nReference $\\ref{generated-equation}$\n';
  try {
   await act(async()=>{root.render(null);await pause(160);});
   store.setState({tabs:[{id:'a',filePath:'/generated/math-viewport.md',content:fixture,savedContent:fixture}],activeId:'a',markdownMode:'visual'});
   await render(false);
   const editor=document.querySelector('.ProseMirror');
   assert.ok(editor.querySelectorAll('[data-deditor-text-pending]').length>80);
   assert.ok(editor.querySelectorAll('[data-deditor-table-pending]').length>90);
   await act(async()=>pause(160));
   assert.ok(editor.querySelector('[data-type="math_inline"][data-value*="label"]'),'equation anchors stay eager');
   assert.ok(editor.querySelector('[data-type="math_inline"][data-value*="ref"]'),'references stay eager');
   const line=fixture.split('\n').findIndex(line=>line.startsWith('Paragraph 99 '))+1;
   await act(async()=>{app.getVisualEditor().navigate(line,15);await pause(80);});
   assert.ok(editor.querySelector('[data-type="math_inline"][data-value="x_{99}^2"] .katex'));
   assert.equal(content(),fixture);
   await act(async()=>app.getVisualEditor().navigate(1,3));app.getVisualEditor().focus();
   editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'a',keyCode:65,ctrlKey:true,bubbles:true,cancelable:true}));
   assert.ok(app.getVisualEditor().clipboard().text.includes('y_{99}'));
   await act(async()=>editor.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Backspace',keyCode:8,bubbles:true,cancelable:true})));
   assert.equal(content().trim(),'');
   await act(async()=>{app.markdownHistory();await pause(100);});assert.equal(content(),fixture);
  } finally {
   await act(async()=>{root.render(null);await pause(160);});
   assert.ok(observers.every(observer=>observer.targets.size===0));window.IntersectionObserver=oldObserver;
   store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:source,savedContent:source},{id:'b',filePath:'/generated/b.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'}],activeId:'a'});
  }
 });
 await test('plain code projection preserves every line and keeps markup inert',async()=>{
  for(const value of ['', 'one\n', '\t中文 <script>bad()</script> &copy;\n\n', 'a\r\nb\r\n']) {
   const pre=app.plainCodePreview(value,document);
   assert.equal(pre.textContent,value);
   assert.equal(pre.querySelectorAll('code > .line').length,value.split('\n').length);
   assert.equal(pre.querySelector('script,iframe,img'),null);
  }
 });
 await test('offscreen code keeps text, reveals highlighting and preserves editing/history',async()=>{
  const oldObserver=window.IntersectionObserver, observers=[];
  window.IntersectionObserver=class {
   constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}
   observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.targets.clear();}
  };
  const fixture='# Generated code\n\n'+Array.from({length:80},(_,i)=>'```javascript\nconst block = '+i+';\n'+('const value = "generated **literal** 中文 &copy;";\n'.repeat(16))+'```\n\n').join('')+'```html\n<button>Generated</button>\n```\n';
  try {
   await act(async()=>{root.render(null);await pause(160);});
   store.setState({tabs:[{id:'a',filePath:'/generated/code-viewport.md',content:fixture,savedContent:fixture}],activeId:'a',markdownMode:'visual'});
   await render(false);
   assert.ok(document.querySelectorAll('[data-deditor-code-plain]').length>=70);
   assert.equal(content(),fixture);
   const sections=[...document.querySelectorAll('.md-code-block')];
   assert.equal(sections[0].querySelectorAll('.md-code-bar button').length,1);
   assert.equal(sections.at(-1).querySelectorAll('.md-code-bar button').length,2);
   assert.equal(sections.at(-1).querySelector('[data-deditor-code-plain]'),null,'HTML keeps its original renderer');
   const target=sections[79];
   await act(async()=>{observers.at(-1).callback([{target,isIntersecting:true}]);await pause(100);});
   for(let i=0;i<30&&target.querySelector('[data-deditor-code-plain]');i++)await act(async()=>{await pause(50);});
   assert.equal(target.querySelector('[data-deditor-code-plain]'),null);
   assert.ok(target.querySelector('.md-code-preview pre.shiki').textContent.includes('const block = 79'));
   assert.equal(content(),fixture,'highlighting must not be an edit');
   await act(async()=>target.querySelector('.md-code-preview').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
   const cm=app.CodeMirrorView.findFromDOM(target.querySelector('.cm-editor'));assert.ok(cm);
   await act(async()=>cm.dispatch({changes:{from:cm.state.doc.length,insert:'\n// Changed'}}));
   assert.ok(content().includes('// Changed'));
   await act(async()=>app.markdownHistory());assert.equal(content(),fixture);
   const language=target.querySelector('.md-code-bar input');
   await act(async()=>{language.value='html';language.dispatchEvent(new Event('change',{bubbles:true}));await pause(60);});
   assert.equal(target.querySelectorAll('.md-code-bar button').length,2,'changing to HTML restores its live toggle');
   await act(async()=>{language.value='javascript';language.dispatchEvent(new Event('change',{bubbles:true}));await pause(60);});
   assert.equal(target.querySelectorAll('.md-code-bar button').length,1);
   assert.equal(content(),fixture);
   await act(async()=>store.setState({markdownSettings:{...store.getState().markdownSettings,customCss:'.md-code-bar { color: red; }'}}));
   await act(async()=>pause(100));
   assert.ok(target.querySelectorAll('.md-code-bar button').length>10,'authored CSS retains the original toolbar DOM');
  } finally {
   await act(async()=>{root.render(null);await pause(160);});
   assert.ok(observers.every(observer=>observer.targets.size===0));
   window.IntersectionObserver=oldObserver;
   store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:source,savedContent:source},{id:'b',filePath:'/generated/b.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'}],activeId:'a',markdownSettings:{...store.getState().markdownSettings,customCss:''}});
  }
 });
 await test('initial editor and source grammar share one tree without retaining the parser override',async()=>{
  const previous=globalThis.Worker;let instance,verified=0,parser;
  globalThis.mdVerifyInitialSyntax=({remark,original,input,tree})=>{
   assert.deepEqual(original.call(remark,input),tree,'actual Milkdown lexical tree must equal the shared source grammar');
   parser={remark,original,tree,copy:structuredClone(tree)};verified++;
  };
  globalThis.Worker=class {
   constructor(){instance=this;}
   postMessage({id,source}){queueMicrotask(()=>this.onmessage?.({data:{id,tree:app.parseSourceSyntax(source)}}));}
   terminate(){}
  };
  const fixtures=[
   '# 中文 &copy; &#x1f600;\r\n\r\n> [!NOTE]\r\n> **可信度：高（仅限 ASN 级）。**数据 **Bold** ~~旧版。~~继续 ==mark== ==重点。==说明 ^up^ ~down~ :smile: $x_1$\r\n\r\n| A | B |\r\n| --- | --- |\r\n| **中文：**正文 | <font color="red">$5</font> 或 $10 |\r\n\r\n',
   '---\nyaml: true\n---\n\n# Frontmatter\n\n[link][id] and [^note]\n\n[id]: https://example.com\n\n[^note]: Footnote\n\n<details><summary>Details</summary>Text</details>\n\n',
   '# Code\n\n```javascript\nconst x = "<tag>";\n```\n\n$$\nx^2\n$$\n\n- [x] Task\n  - nested\n\n![Generated](./generated.png)\n\n',
  ];
  try {
   for (let i=0;i<fixtures.length;i++) {
    await act(async()=>{root.render(null);await pause(160);});
    const fixture=fixtures[i].repeat(Math.ceil(50000/fixtures[i].length));
    store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:fixture,savedContent:fixture}],activeId:'a',markdownMode:'visual'});
    await render(false);
    assert.equal(app.getVisualEditor()?.source,fixture);
    assert.equal(verified,i+1);
    assert.equal(parser.remark.parse,parser.original,'override is consumed exactly once');
    assert.deepEqual(parser.tree,parser.copy,'downstream transforms cannot mutate the shared tree');
   }
  } finally {
   instance?.onerror?.({preventDefault(){}});globalThis.Worker=previous;delete globalThis.mdVerifyInitialSyntax;
   await act(async()=>{root.render(null);await pause(160);});
   store.setState({tabs:[{id:'a',filePath:'/generated/a.md',content:source,savedContent:source},{id:'b',filePath:'/generated/b.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'}],activeId:'a'});
  }
 });
 for (const [name,value] of [
  ['plain words','AT&T a_b 中文_测试'],
  ['literal entities','&copy; &#65; &unknown;'],
  ['backslashes','a\\_b a\\&b'],
  ['adjacent syntax','_literal_ *literal* [literal]'],
 ]) await test('format/save/history/remount: '+name,async()=>{
  // Insert Markdown through the live bridge, then convert the paragraph to a list.
  await setSource('Start\n');
  await act(async()=>{app.getVisualEditor().navigate(1,1);app.getVisualEditor().insert(value,false);});
  const before=content();
  const renderedBefore=await app.renderMarkdown(before,{theme:'light'});
  await act(async()=>app.getVisualEditor().prefix('- '));
  const after=content();assert.notEqual(after,before);
  const html=await app.renderMarkdown(after,{theme:'light'});
  const template=document.createElement('template');template.innerHTML=html;
  assert.ok(template.content.querySelector('li'),'list conversion');
  const original=document.createElement('template');original.innerHTML=renderedBefore;
  assert.equal(template.content.textContent.trim(),original.content.textContent.trim(),'text preserved by conversion');
  if(name==='plain words')assert.ok(after.includes(value),'readable text');
  await act(async()=>app.saveFile());assert.equal(writes.at(-1).content,after);
  await act(async()=>app.markdownHistory());assert.equal(content(),before,'single undo');
  await act(async()=>app.markdownHistory(true));assert.equal(content(),after,'redo');
  await act(async()=>root.render(null));await render(false);
  assert.equal(content(),after,'remount keeps serialized source');
 });
 for(const theme of ['light','dark'])await test('whole table move/history: '+theme,async()=>{
  store.setState({theme});
  const value='Before\n\n| Name | Value |\n| :--- | ---: |\n| **AT&T** | a_b |\n| 中文 | [Link](https://example.com) |\n\nAfter\n';
  await setSource(value);
  const beforeTable=document.querySelector('.ProseMirror table').textContent;
  const handle=document.querySelector('.md-table-drag');assert.ok(handle);
  await act(async()=>handle.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true,cancelable:true})));
  const moved=content();assert.notEqual(moved,value);
  assert.ok(moved.indexOf('After')<moved.indexOf('| Name'),'table follows next paragraph');
  assert.equal(document.querySelector('.ProseMirror table').textContent,beforeTable);
  await act(async()=>app.saveFile());assert.equal(writes.at(-1).content,moved);
  await act(async()=>app.markdownHistory());assert.equal(content(),value);
  await act(async()=>app.markdownHistory(true));assert.equal(content(),moved);
  await render(true);assert.equal(app.getVisualEditor()?.editable,false);
  const readonlyHandle=document.querySelector('.md-table-drag');
  if(readonlyHandle)await act(async()=>readonlyHandle.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true,cancelable:true})));
  assert.equal(content(),moved,'readonly does not move');
 });
 await test('inline formula output repeats and equation references stay current',async()=>{
  const formula = number => '# Math\n\nInline $x_1$ and $x_1$. Reference $\\eqref{goal}$.\n\n$$\na \\tag{' + number + '}\\label{goal}\n$$\n';
  for (const number of [7, 9]) {
   const original = formula(number);
   await setSource(original);
   const editor = document.querySelector('.ProseMirror');
   const repeated = [...editor.querySelectorAll('[data-type="math_inline"][data-value="x_1"]')];
   assert.equal(repeated.length,2);
   assert.ok(repeated[0].querySelector('.katex'));
   assert.equal(repeated[0].innerHTML,repeated[1].innerHTML);
   const reference = editor.querySelector('[data-type="math_inline"] a[href="#md-equation-goal"]');
   assert.ok(reference?.textContent.includes(String(number)));
   assert.equal(content(),original);
  }
 });
 await test('fixed Markdown HTML stays in its own viewport',async()=>{
  const overlay = '<div style="position: fixed; inset: 0; z-index: 2147483647"><button>Example</button><iframe srcdoc="<p>Nested page</p>"></iframe></div>';
  const original = '# Before\n\n' + overlay + '\n\n<details style="position: relative"><summary>Details</summary>Ordinary markup</details>\n\n## After\n';
  await setSource(original);
  const editor = document.querySelector('.ProseMirror');
  const frame = editor.querySelector('iframe.md-html-document');
  assert.ok(frame?.srcdoc.includes('<button>Example</button>'));
  assert.match(frame.srcdoc, /srcdoc="[^"]*Nested page/);
  assert.ok(frame.getAttribute('sandbox').includes('allow-scripts'));
  assert.ok(editor.querySelector('details > summary'));
  assert.equal(editor.querySelector('h2').textContent,'After');
  assert.equal(content(),original);
  const inline = document.createElement('template');
  inline.innerHTML = app.markdownDisplayHtml(await app.renderMarkdown('Before <span style="POSITION: fixed !important">Overlay</span> after',{theme:'light'}));
  assert.equal(inline.content.querySelector('p').textContent,'Before  after');
  assert.ok(inline.content.querySelector('iframe[data-html-document]')?.dataset.htmlDocument.includes('Overlay'));
  const unclosed = '<div style="position:fixed">Overlay\n\n## Next heading\n';
  inline.innerHTML = app.markdownDisplayHtml(await app.renderMarkdown(unclosed,{theme:'light'}));
  assert.equal(inline.content.querySelector('h2')?.textContent,'Next heading');
  assert.ok(!inline.content.querySelector('iframe[data-html-document]')?.dataset.htmlDocument.includes('Next heading'));
  const exported = await app.renderMarkdown(unclosed,{theme:'light',isolateFixedHtml:false});
  assert.ok(exported.includes('<div style="position:fixed">Overlay'));
 });
 await test('diagram selection only suppresses native highlight while the block is selected',async()=>{
  const original = 'Text\n\n```mermaid\n```\n\nAfter\n';
  await setSource(original);
  const editor = document.querySelector('.ProseMirror');
  const diagram = editor.querySelector('.md-diagram-block');
  assert.ok(diagram);
  assert.equal(editor.classList.contains('md-diagram-selected'),false);
  await act(async()=>diagram.querySelector('.md-diagram-family').click());
  assert.ok(diagram.classList.contains('ProseMirror-selectednode'));
  assert.ok(editor.classList.contains('md-diagram-selected'));
  await act(async()=>app.getVisualEditor().navigate(1,1));
  assert.equal(editor.classList.contains('md-diagram-selected'),false);
  assert.equal(content(),original);
 });
 await test('select all and delete with a footnote clears document cleanly and preserves history',async()=>{
  const original = 'Intro[^n]\r\n\r\nAnother paragraph\r\n\r\n[^n]: Note\r\n';
  await setSource(original);
  app.getVisualEditor().focus();
  const editor = document.querySelector('.ProseMirror');
  const keydown = (key, keyCode, ctrlKey = false) =>
    editor.dispatchEvent(new window.KeyboardEvent('keydown', { key, keyCode, ctrlKey, bubbles: true, cancelable: true }));
  await act(async()=>{keydown('a',65,true);keydown('Backspace',8);});
  const deleted = '';
  assert.equal(content(),deleted);
  await act(async()=>app.saveFile());assert.equal(writes.at(-1).content,deleted);
  await act(async()=>app.markdownHistory());assert.equal(content(),original);
  await act(async()=>app.markdownHistory(true));assert.equal(content(),deleted);
 });
 await test('save failure preserves dirty source',async()=>{
  await setSource('Generated unsaved text\n');failed=true;
  const before=content(),count=writes.length;
  try{await act(async()=>app.saveFile());}catch{}finally{failed=false;}
  assert.equal(content(),before);assert.equal(writes.length,count);
  assert.notEqual(store.getState().tabs[0].savedContent,before);
 });
 await test('CJK punctuation adjacent to bold, italic, strikethrough, and highlight renders across Visual, Preview, and Source Mode',async()=>{
  const cmSupport = await app.detectLang('/generated/cjk.md').cm();
  const lezerTypes = text => {
    const out = [];
    cmSupport.language.parser.parse(text).iterate({ enter: n => { if (/^(StrongEmphasis|Emphasis|Strikethrough)$/.test(n.name)) out.push(`${n.name}:${text.slice(n.from, n.to)}`); } });
    return out;
  };
  const repro = '**可信度：高（仅限 ASN 级）。**数据来自 Cloudflare 全球真实 HTTP 流量统计，比经验估算更客观。';
  await setSource(repro);
  assert.deepEqual([...document.querySelectorAll('.ProseMirror strong')].map(el => el.textContent), ['可信度：高（仅限 ASN 级）。'], 'Visual renders repro bold');
  assert.equal(content(), repro);
  const reproHtml = await app.renderMarkdown(repro, { theme: 'light' });
  assert.ok(reproHtml.includes('<strong>可信度：高（仅限 ASN 级）。</strong>数据来自'), 'Preview renders repro bold');
  assert.deepEqual(lezerTypes(repro), ['StrongEmphasis:**可信度：高（仅限 ASN 级）。**'], 'Source Mode highlights repro bold');

  // Horizontal matrix: opening/closing CJK punct, ASCII punct + CJK, multiple bolds (no inversion),
  // italic, bold+italic, nesting, strikethrough, highlight, underscore punct, symbols, astral CJK,
  // inline code/link/HTML/table/heading/callout/list.
  const positiveDoc = [
    '## **可信度：高。**标题',
    '',
    '**注意！**继续和**问题？**回答',
    '',
    '数据**（仅限 ASN 级）**后续 Cloudflare**（仅限 ASN 级）**CDN **ASN (v4)**数据 数据**“引号内容”**后续',
    '',
    '*可信度：高。*数据 ***可信度：高。***数据 *前置**重点。**后置*',
    '',
    '~~可信度：高。~~数据 数据~~（旧版）~~后续 ==可信度：高。==数据 数据==（重点）==后续',
    '',
    '中文，_重点。_，数据 （__可信度：高。__） **重点～**数据 **评分★**推荐 **温度37℃**正常 **𠀀。**𠀁 **重点🔥**数据 **葛\u{E0100}。**数据',
    '',
    '中文**`Cmd+K`**快捷键 参考**[文档](https://example.com)**说明 **<font color="red">可信度：高。</font>**数据 [**链接粗体。**继续](https://example.com)',
    '',
    '日本語**「引用」**テスト **신뢰도: 높음.**데이터',
    '',
    '| 指标 | 说明 |',
    '| --- | --- |',
    '| **可信度：高。**数据 | 数据~~（旧版）~~后续 ==重点。==说明 |',
    '',
    '- [x] **任务项。**完成',
    '',
    '> [!NOTE]',
    '> **提示：重要。**内容',
  ].join('\n');
  await setSource(positiveDoc);
  const strongTexts = [...document.querySelectorAll('.ProseMirror strong')].map(el => el.textContent);
  for (const expected of [
    '可信度：高。', '注意！', '问题？', '（仅限 ASN 级）', 'ASN (v4)', '“引号内容”',
    '重点。', '重点～', '评分★', '温度37℃', '𠀀。', '重点🔥', '葛\u{E0100}。',
    'Cmd+K', '文档', '链接粗体。', '「引用」', '신뢰도: 높음.', '任务项。', '提示：重要。',
  ]) {
    assert.ok(strongTexts.includes(expected), `Visual strong includes "${expected}"`);
  }
  assert.ok(!strongTexts.includes('继续和'), 'adjacent CJK bolds must not invert');
  const emTexts = [...document.querySelectorAll('.ProseMirror em')].map(el => el.textContent);
  assert.ok(emTexts.includes('可信度：高。') && emTexts.includes('重点。') && emTexts.includes('前置重点。后置'), 'Visual em renders CJK');
  const delTexts = [...document.querySelectorAll('.ProseMirror del')].map(el => el.textContent);
  assert.ok(delTexts.includes('可信度：高。') && delTexts.includes('（旧版）'), 'Visual strikethrough renders CJK');
  const markTexts = [...document.querySelectorAll('.ProseMirror mark')].map(el => el.textContent);
  assert.ok(markTexts.includes('可信度：高。') && markTexts.includes('（重点）') && markTexts.includes('重点。'), 'Visual highlight renders CJK');
  assert.equal(content(), positiveDoc, 'Visual keeps exact source untouched');

  const positiveHtml = await app.renderMarkdown(positiveDoc, { theme: 'light' });
  const tpl = document.createElement('template');
  tpl.innerHTML = positiveHtml;
  const previewStrongs = [...tpl.content.querySelectorAll('strong')].map(el => el.textContent);
  assert.ok(previewStrongs.includes('注意！') && previewStrongs.includes('问题？') && !previewStrongs.includes('继续和'), 'Preview renders adjacent CJK bolds without inversion');
  assert.ok([...tpl.content.querySelectorAll('s')].some(el => el.textContent === '可信度：高。'), 'Preview renders CJK strikethrough');
  assert.ok([...tpl.content.querySelectorAll('mark')].some(el => el.textContent === '可信度：高。'), 'Preview renders CJK highlight');
  assert.ok(lezerTypes('**注意！**继续和**问题？**回答').length === 2, 'Source Mode highlights both adjacent CJK bolds');
  assert.deepEqual(lezerTypes('***可信度：高。***数据'), ['Emphasis:***可信度：高。***', 'StrongEmphasis:**可信度：高。**'], 'Source Mode highlights CJK bold+italic');
  assert.deepEqual(lezerTypes('~~可信度：高。~~数据'), ['Strikethrough:~~可信度：高。~~'], 'Source Mode highlights CJK strikethrough');

  // Negative / strict CommonMark & intraword underscore preservation.
  const negativeDoc = '中文_测试_结果 a_中文_3 foo_bar_baz a*"foo"*b **foo(bar)**baz \\*\\*字面。\\*\\*数据 contact _user@example.com now';
  await setSource(negativeDoc);
  assert.equal(document.querySelectorAll('.ProseMirror strong, .ProseMirror em, .ProseMirror del, .ProseMirror mark').length, 0, 'negative cases must not gain emphasis in Visual');
  assert.equal(document.querySelector('.ProseMirror a')?.getAttribute('href'), 'mailto:_user@example.com', 'underscore email autolink preserved');
  const negHtml = await app.renderMarkdown(negativeDoc, { theme: 'light' });
  assert.ok(!/<(strong|em|s|del|mark)\b/.test(negHtml), 'negative cases must not gain emphasis in Preview');
  assert.deepEqual(lezerTypes('中文_测试_结果 a_中文_3 foo_bar_baz a*"foo"*b **foo(bar)**baz'), [], 'negative cases stay plain in Source Mode');

  // Interactive editing: toggle Bold on CJK text ending with period before CJK prose -> no &#x6570;,
  // enters inline source projection cleanly, survives save, undo/redo, remount, and Cmd+Shift+V paste.
  await setSource('可信度：高（仅限 ASN 级）。数据');
  await act(async()=>{app.getVisualEditor().navigate(1,1,{length:16});await pause(30);});
  await act(async()=>{app.getVisualEditor().wrap('**','**');await pause(50);});
  assert.equal(content(), '**可信度：高（仅限 ASN 级）。**数据', 'Cmd+B on CJK punct before CJK serializes cleanly without entity');
  assert.deepEqual([...document.querySelectorAll('.ProseMirror strong')].map(el => el.textContent), ['可信度：高（仅限 ASN 级）。']);
  await act(async()=>{app.getVisualEditor().navigate(1,5);await pause(30);});
  assert.equal(document.querySelector('.md-inline-source')?.textContent, '**可信度：高（仅限 ASN 级）。**', 'clicking into CJK bold opens exact inline source');
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
   await pause(30);
  });
  assert.equal(document.querySelector('.md-inline-source'), null, 'Escape closes inline source');
  assert.deepEqual([...document.querySelectorAll('.ProseMirror strong')].map(el => el.textContent), ['可信度：高（仅限 ASN 级）。'], 'closing inline source restores CJK bold');
  await act(async()=>app.saveFile());assert.equal(writes.at(-1).content, '**可信度：高（仅限 ASN 级）。**数据');
  await act(async()=>root.render(null));await render(false);
  assert.deepEqual([...document.querySelectorAll('.ProseMirror strong')].map(el => el.textContent), ['可信度：高（仅限 ASN 级）。'], 'bold survives reload');
  await act(async()=>app.markdownHistory());assert.equal(content(), '可信度：高（仅限 ASN 级）。数据', 'undo bold');
  await act(async()=>app.markdownHistory(true));assert.equal(content(), '**可信度：高（仅限 ASN 级）。**数据', 'redo bold');

  await setSource('');
  mockClipboard = repro;
  app.getVisualEditor().focus();
  await act(async()=>{
   document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key:'v',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   await pause(50);
  });
  assert.equal(content(), repro, 'Cmd+Shift+V preserves CJK bold source');
  assert.deepEqual([...document.querySelectorAll('.ProseMirror strong')].map(el => el.textContent), ['可信度：高（仅限 ASN 级）。'], 'Cmd+Shift+V renders CJK bold');
 });
 await test('inline source closes before boundary Backspace/Delete without corrupting styles or history',async()=>{
  const { TextSelection } = await import('@milkdown/kit/prose/state');
  const openInlineAt = async (line, col, offsetInInline) => {
   await act(async()=>{
    app.getVisualEditor().focus();
    app.getVisualEditor().navigate(line, col);
    await pause(40);
    if (!document.querySelector('.md-inline-source')) {
     document.querySelector('.ProseMirror').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
     await pause(40);
    }
   });
   const view = globalThis.mdVerifyVisualView;
   let found = null;
   view.state.doc.descendants((node, pos) => {
    if (node.type.name === 'deditor_inline_source') { found = { node, pos }; return false; }
   });
   assert.ok(found, `inline source should open at (${line}, ${col})`);
   await act(async()=>{
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, found.pos + 1 + offsetInInline)));
    await pause(20);
   });
   return found;
  };
  const press = async (key, options = {}) => {
   const editor = document.querySelector('.ProseMirror');
   const keyCodes = { Backspace: 8, Delete: 46, ']': 221, '[': 219 };
   const keyCode = options.keyCode ?? keyCodes[key] ?? key.toUpperCase().charCodeAt(0);
   await act(async()=>{
    editor.dispatchEvent(new window.KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true, ...options }));
    await pause(40);
   });
  };

  // 1. Main path: list item starting with inline code, Backspace at offset 0 before opening backtick (1st & 2nd press + undo/redo)
  const listFixture = [
   '* **Cloudflare（第一道门：GeoIP 地区限制 + 边缘 WAF/Bot 防护）**',
   '* `claude.ai`、`api.anthropic.com` 全线套在 Cloudflare 后面。',
   '',
   '* **关键细节**：直接决定 `CF-IPCountry` 和拦截结果。',
   '',
  ].join('\n');
  await setSource(listFixture);
  const opened = await openInlineAt(2, 6, 0);
  assert.equal(opened.node.textContent, '`claude.ai`');
  await press('Backspace');
  const expectedAfterFirst = [
   '* **Cloudflare（第一道门：GeoIP 地区限制 + 边缘 WAF/Bot 防护）**',
   '',
   '  `claude.ai`、`api.anthropic.com` 全线套在 Cloudflare 后面。',
   '',
   '* **关键细节**：直接决定 `CF-IPCountry` 和拦截结果。',
   '',
  ].join('\n');
  assert.equal(content(), expectedAfterFirst, '1st Backspace at offset 0 merges list item cleanly');
  assert.equal(document.querySelector('.md-inline-source'), null, 'inline source stays closed after 1st Backspace');
  assert.equal(document.querySelector('.ProseMirror span[style*="color"]'), null, 'must not inject color spans');
  assert.deepEqual([...document.querySelectorAll('.ProseMirror code')].map(n => n.textContent), ['claude.ai', 'api.anthropic.com', 'CF-IPCountry']);
  await act(async()=>app.markdownHistory());
  assert.equal(content(), listFixture, 'undo after 1st Backspace restores original list items');
  await act(async()=>app.markdownHistory(true));
  assert.equal(content(), expectedAfterFirst, 'redo restores continuation paragraph');
  await press('Backspace');
  const expectedAfterSecond = [
   '* **Cloudflare（第一道门：GeoIP 地区限制 + 边缘 WAF/Bot 防护）**`claude.ai`、`api.anthropic.com` 全线套在 Cloudflare 后面。',
   '',
   '* **关键细节**：直接决定 `CF-IPCountry` 和拦截结果。',
   '',
  ].join('\n');
  assert.equal(content(), expectedAfterSecond, '2nd Backspace joins onto previous line preserving inline code');
  assert.deepEqual([...document.querySelectorAll('.ProseMirror code')].map(n => n.textContent), ['claude.ai', 'api.anthropic.com', 'CF-IPCountry']);
  await act(async()=>app.markdownHistory());
  assert.equal(content(), expectedAfterFirst, 'undo after 2nd Backspace restores continuation paragraph');
  await act(async()=>app.markdownHistory());
  assert.equal(content(), listFixture, 'second undo restores original list items');
  await act(async()=>app.markdownHistory(true));
  assert.equal(content(), expectedAfterFirst, '1st redo reapplies list merge');
  await act(async()=>app.markdownHistory(true));
  assert.equal(content(), expectedAfterSecond, '2nd redo reapplies paragraph join');

  // 2. Block boundaries: first list item bold, task item, heading, paragraph join, and table cell
  await setSource('* **First**\n* next');
  await openInlineAt(1, 5, 0);
  await press('Backspace');
  assert.equal(content(), '**First**\n\n* next', 'first list item bold lifts cleanly');
  assert.equal(document.querySelector('.ProseMirror strong')?.textContent, 'First');

  await setSource('- [ ] Task 1\n- [ ] `code`');
  await openInlineAt(2, 9, 0);
  await press('Backspace');
  assert.equal(content(), '* [ ] Task 1\n\n`code`', 'task item starting with inline code lifts cleanly');
  assert.equal(document.querySelector('.ProseMirror code')?.textContent, 'code');

  await setSource('## `code` title');
  await openInlineAt(1, 6, 0);
  await press('Backspace');
  assert.equal(content(), '# `code` title', 'heading starting with inline code downgrades cleanly');
  assert.equal(document.querySelector('.ProseMirror h1 code')?.textContent, 'code');

  await setSource('Para 1\n\n`claude.ai` world');
  await openInlineAt(3, 5, 0);
  await press('Backspace');
  assert.equal(content(), 'Para 1`claude.ai` world', 'paragraph starting with inline code joins previous paragraph cleanly');
  assert.equal(document.querySelector('.ProseMirror code')?.textContent, 'claude.ai');

  await setSource('| A | B |\n| --- | --- |\n| x | `code` |\n');
  await openInlineAt(3, 9, 0);
  const cellBack = new window.KeyboardEvent('keydown', { key: 'Backspace', keyCode: 8, bubbles: true, cancelable: true });
  await act(async()=>{ document.querySelector('.ProseMirror').dispatchEvent(cellBack); await pause(40); });
  assert.equal(cellBack.defaultPrevented, true, 'table cell Backspace at cell start prevents native contenteditable fallthrough');
  assert.equal(document.querySelector('.md-inline-source'), null, 'table cell Backspace at offset 0 closes inline source');
  assert.equal(document.querySelector('.ProseMirror td code')?.textContent, 'code');
  assert.equal(document.querySelector('.ProseMirror span[style*="color"]'), null);
  await openInlineAt(3, 9, '`code`'.length);
  const cellDel = new window.KeyboardEvent('keydown', { key: 'Delete', keyCode: 46, bubbles: true, cancelable: true });
  await act(async()=>{ document.querySelector('.ProseMirror').dispatchEvent(cellDel); await pause(40); });
  assert.equal(cellDel.defaultPrevented, true, 'table cell Delete at cell end prevents native contenteditable fallthrough');
  assert.equal(document.querySelector('.md-inline-source'), null, 'table cell Delete at end closes inline source');

  // 3. Forward Delete at end boundary (at === size) in list & task list
  await setSource('* `claude.ai`\n* `next`');
  await openInlineAt(1, 5, '`claude.ai`'.length);
  await press('Delete');
  assert.equal(content(), '* `claude.ai`\n\n  `next`', 'forward Delete at end of inline code merges list items cleanly');
  assert.deepEqual([...document.querySelectorAll('.ProseMirror code')].map(n => n.textContent), ['claude.ai', 'next']);
  assert.equal(document.querySelector('.ProseMirror span[style*="color"]'), null);

  await setSource('- [ ] `one`\n- [ ] `two`');
  await openInlineAt(1, 9, '`one`'.length);
  await press('Delete');
  assert.equal(content(), '* [ ] `onetwo`', 'forward Delete at end of task inline code runs joinTaskForward cleanly');
  assert.equal(document.querySelector('.ProseMirror code')?.textContent, 'onetwo');

  // 4. Modified inline source followed by Backspace at offset 0 preserves edited content and splits undo cleanly
  await setSource('* **One**\n* `claude.ai`');
  const mod = await openInlineAt(2, 5, 1);
  await act(async()=>{
   const view = globalThis.mdVerifyVisualView;
   view.dispatch(view.state.tr.insertText('x', mod.pos + 2));
   await pause(30);
  });
  assert.equal(content(), '* **One**\n* `xclaude.ai`');
  await act(async()=>{
   const view = globalThis.mdVerifyVisualView;
   view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, mod.pos + 1)));
   await pause(20);
  });
  await press('Backspace');
  assert.equal(content(), '* **One**\n\n  `xclaude.ai`', 'modified inline source is committed before boundary Backspace');
  assert.equal(document.querySelector('.ProseMirror code')?.textContent, 'xclaude.ai');
  await act(async()=>app.markdownHistory());
  assert.equal(content(), '* **One**\n* `xclaude.ai`', 'undo separates boundary Backspace from inline edit');
  await act(async()=>app.markdownHistory());
  assert.equal(content(), '* **One**\n* `claude.ai`', 'second undo restores original inline code');

  // 5. Non-boundary regressions: interior Backspace/Delete stays open; Meta+Backspace with preceding text closes; format pairs keep Backspace cleanup
  await setSource('* **One**\n* `claude.ai`');
  await openInlineAt(2, 5, 1);
  await press('Backspace');
  assert.equal(document.querySelector('.md-inline-source')?.textContent, '`claude.ai`', 'Backspace at offset 1 does not prematurely close inline source');
  await openInlineAt(2, 5, '`claude.ai`'.length - 1);
  await press('Delete');
  assert.equal(document.querySelector('.md-inline-source')?.textContent, '`claude.ai`', 'Delete at size-1 does not prematurely close inline source');

  await setSource('hello `claude.ai` world');
  await openInlineAt(1, 10, 5);
  await press('Backspace', { metaKey: true });
  assert.equal(document.querySelector('.md-inline-source'), null, 'Meta+Backspace with preceding text closes inline source before line deletion');

  await setSource('`claude.ai` world');
  await openInlineAt(1, 4, 5);
  await press('Backspace', { metaKey: true });
  assert.equal(document.querySelector('.md-inline-source')?.textContent, '`claude.ai`', 'Meta+Backspace at block start stays inside inline source');

  await setSource('hello ');
  await act(async()=>{
   const view = globalThis.mdVerifyVisualView;
   view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.doc.content.size - 1)));
   view.someProp('handleTextInput', h => h(view, view.state.selection.from, view.state.selection.to, '`', () => view.state.tr.insertText('`')));
   await pause(30);
  });
  assert.equal(document.querySelector('.md-inline-source')?.textContent, '``', 'typing backtick opens empty format pair');
  await press('Backspace');
  assert.equal(document.querySelector('.md-inline-source'), null, 'Backspace inside empty format pair still deletes the pair');
  assert.equal(content(), 'hello ');

  // 6. Horizontal audit: toolbar outdent, Mod-e / macOS Option-glyph shortcuts, Mod-[ / Mod-], stale projection recovery, and WebKit synthetic color-span defense
  await setSource('* Parent\n  * `child`');
  await openInlineAt(2, 7, 2);
  await act(async()=>{ app.getVisualEditor().outdent(); await pause(40); });
  assert.equal(document.querySelector('.md-inline-source'), null, 'toolbar outdent closes inline source first');
  assert.equal(content(), '* Parent\n* `child`', 'toolbar outdent unindents nested item while inline source was open');

  await setSource('* Parent\n* `child`');
  await openInlineAt(2, 5, 2);
  await press(']', { ctrlKey: true, code: 'BracketRight' });
  assert.equal(document.querySelector('.md-inline-source'), null, 'Mod-] closes inline source before sinking list item');
  assert.equal(content(), '* Parent\n  * `child`', 'Mod-] sinks list item cleanly');
  await openInlineAt(2, 7, 2);
  await press('[', { ctrlKey: true, code: 'BracketLeft' });
  assert.equal(document.querySelector('.md-inline-source'), null, 'Mod-[ closes inline source before lifting list item');
  assert.equal(content(), '* Parent\n* `child`', 'Mod-[ lifts list item cleanly');

  await setSource('Use `code` here');
  await openInlineAt(1, 7, 2);
  await press('≈', { metaKey: true, altKey: true, code: 'KeyX', keyCode: 88 });
  assert.equal(document.querySelector('.md-inline-source'), null, 'macOS Cmd+Option+X glyph closes inline source before toggling strikethrough');

  await setSource('Use `code` here');
  await openInlineAt(1, 7, 2);
  await press('™', { ctrlKey: true, altKey: true, code: 'Digit2', keyCode: 50 });
  assert.equal(document.querySelector('.md-inline-source'), null, 'macOS Option+2 glyph closes inline source before heading shortcut');
  assert.equal(content(), '## Use `code` here', 'Mod-Alt-2 turns paragraph with inline code into heading');

  await setSource('* **Cloudflare**\n* `claude.ai`');
  await openInlineAt(2, 5, 0);
  await press('\x08', { ctrlKey: true, code: 'KeyH', keyCode: 72 });
  assert.equal(document.querySelector('.md-inline-source'), null, 'Ctrl+H control char closes inline source at offset 0');

  await setSource('* `claude.ai`\n* `next`');
  await openInlineAt(1, 5, '`claude.ai`'.length);
  await press('\x04', { ctrlKey: true, code: 'KeyD', keyCode: 68 });
  assert.equal(document.querySelector('.md-inline-source'), null, 'Ctrl+D control char closes inline source at end');

  // External edit while projection is open reconciles cleanly on the microtask without stale sourceFrom corruption
  await setSource('prefix `claude.ai` suffix');
  const openForStale = await openInlineAt(1, 10, 2);
  await act(async()=>{
   const view = globalThis.mdVerifyVisualView;
   view.dispatch(view.state.tr.insertText('XX', 1));
   await pause(50);
  });
  assert.equal(document.querySelector('.md-inline-source'), null, 'external edit outside projection reconciles and closes stale inline source');
  assert.equal(content(), 'XXprefix `claude.ai` suffix', 'source stays consistent after external edit');
  assert.equal(document.querySelector('.ProseMirror code')?.textContent, 'claude.ai');
  assert.ok(openForStale.pos > 0);

  // Live DOM synthetic browser style spans (without data-deditor-color/background) must not turn into color marks, while authored marks survive
  await setSource('<span style="color:#e03131">Authored</span> and plain');
  const authoredSpan = document.querySelector('.ProseMirror span[data-deditor-color]');
  assert.ok(authoredSpan, 'authored color mark carries data-deditor-color in live DOM');
  const { DOMParser: ProseDOMParser } = await import('@milkdown/kit/prose/model');
  const parser = ProseDOMParser.fromSchema(globalThis.mdVerifyVisualView.state.schema);
  const hostP = document.querySelector('.ProseMirror p');
  const synthetic = document.createElement('span');
  synthetic.setAttribute('style', 'color: rgb(52, 59, 70); background-color: rgb(244, 245, 247);');
  synthetic.textContent = 'synthetic';
  hostP.append(synthetic);
  try {
   const parsedLive = parser.parseSlice(hostP);
   let syntheticMarks = [];
   let authoredMarks = [];
   parsedLive.content.descendants(node => {
    if (node.isText && node.text === 'synthetic') syntheticMarks = node.marks.map(m => m.type.name);
    if (node.isText && node.text === 'Authored') authoredMarks = node.marks.map(m => m.type.name);
   });
   assert.deepEqual(syntheticMarks, [], 'synthetic connected span inside .ProseMirror must not become deditor_color/background');
   assert.deepEqual(authoredMarks, ['deditor_color'], 'authored connected span keeps deditor_color');
  } finally {
   synthetic.remove();
  }
 });
 await test('visual line breaks, block deletions, list/quote exits, soft breaks, and footnotes never accumulate extra blank lines',async()=>{
  const press = async (key, extra = {}) => {
   const keyCodes = { Enter: 13, Backspace: 8, Delete: 46, ArrowUp: 38, ArrowDown: 40 };
   await act(async()=>{
    document.querySelector('.ProseMirror').dispatchEvent(new window.KeyboardEvent('keydown',{key,keyCode:keyCodes[key]??0,bubbles:true,cancelable:true,...extra}));
    await pause(20);
   });
  };
  const typeText = async text => {
   await act(async()=>{
    const view = globalThis.mdVerifyVisualView;
    const { from, to } = view.state.selection;
    if (!view.someProp('handleTextInput', f => f(view, from, to, text, () => view.state.tr.insertText(text, from, to)))) {
     view.dispatch(view.state.tr.insertText(text, from, to));
    }
    await pause(20);
   });
  };
  // Round 1: Repeated Enter/Backspace and multi-empty-paragraph out-of-order typing + source-mode undo skip
  await setSource('Para 1\n\nPara 2');
  await act(async()=>{app.getVisualEditor().navigate(1,7);await pause(20);});
  for (let i = 0; i < 4; i++) {
   await press('Enter');
   assert.equal(content(),'Para 1\n\nPara 2',`Enter #${i+1} adds no blank lines`);
   await press('Backspace');
   assert.equal(content(),'Para 1\n\nPara 2',`Backspace #${i+1} keeps source exact`);
  }
  await press('Enter');
  await press('Enter');
  assert.equal(content(),'Para 1\n\nPara 2','double Enter keeps source clean');
  assert.equal(document.querySelectorAll('.ProseMirror p').length,4,'double Enter shows two empty visual paragraphs');
  await typeText('Second');
  assert.equal(content(),'Para 1\n\nSecond\n\nPara 2','typing into second empty paragraph leaves single blank gaps');
  await act(async()=>{
   const view = globalThis.mdVerifyVisualView;
   const { TextSelection } = await import('@milkdown/kit/prose/state');
   // Move caret into the still-empty paragraph between Para 1 and Second (pos after Para 1 is 8, inside empty para is 9)
   const pos = view.state.doc.child(0).nodeSize + 1;
   view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
   await pause(20);
  });
  await typeText('First');
  assert.equal(content(),'Para 1\n\nFirst\n\nSecond\n\nPara 2','typing into earlier empty paragraph preserves exact single blank gaps');
  // Visual-only Enter before switching to source mode must not block source-mode undo
  await setSource('Alpha\n\nBeta');
  await act(async()=>{app.getVisualEditor().navigate(1,6);await pause(20);});
  await typeText('!');
  assert.equal(content(),'Alpha!\n\nBeta');
  await press('Enter');
  assert.equal(content(),'Alpha!\n\nBeta');
  await act(async()=>{store.setState({markdownMode:'source'});await pause(20);});
  await act(async()=>{app.markdownHistory();await pause(20);});
  assert.equal(content(),'Alpha\n\nBeta','source-mode undo skips visual-only empty-paragraph entries');
  await act(async()=>{store.setState({markdownMode:'visual'});await pause(20);});

  // Round 2: Single-newline gaps, EOF trailing newline, start/end Enter, sequential block deletions, untouched extra blank lines
  await setSource('Para 1\n');
  await act(async()=>{app.getVisualEditor().navigate(1,7);await pause(20);});
  await press('Enter');
  assert.equal(content(),'Para 1\n','Enter after EOF trailing newline adds no extra newline');
  await typeText('Para 2');
  assert.equal(content(),'Para 1\n\nPara 2\n','typing after EOF Enter keeps one blank line and trailing newline');

  await setSource('# Title\nPara 1');
  await act(async()=>{app.getVisualEditor().navigate(1,8);await pause(20);});
  await press('Enter');
  assert.equal(content(),'# Title\nPara 1','Enter after single-newline heading keeps source intact');
  await typeText('Mid');
  assert.equal(content(),'# Title\n\nMid\n\nPara 1','typing after single-newline heading adds only the missing newline');

  await setSource('# Title\nPara 1');
  await act(async()=>{app.getVisualEditor().navigate(1,4);await pause(20);});
  await act(async()=>{app.getVisualEditor().prefix('');await pause(20);});
  assert.equal(content(),'Title\n\nPara 1','converting single-newline heading to paragraph separates blocks cleanly');

  await setSource('A\n\nB\n\nC\n\nD');
  await act(async()=>{app.getVisualEditor().navigate(3,1,{length:1});await pause(20);});
  await press('Backspace');
  assert.equal(content(),'A\n\nC\n\nD','emptying middle paragraph removes its redundant separator');
  await press('Backspace');
  assert.equal(content(),'A\n\nC\n\nD','removing empty paragraph leaves exact single blank line');
  await act(async()=>{app.getVisualEditor().navigate(3,1,{length:1});await pause(20);});
  await press('Backspace');
  await press('Backspace');
  assert.equal(content(),'A\n\nD','sequential middle deletions keep single blank line');
  await act(async()=>{app.getVisualEditor().navigate(1,1,{length:1});await pause(20);});
  await press('Backspace');
  assert.equal(content(),'D','emptying first paragraph leaves no leading blank lines');
  await act(async()=>{app.getVisualEditor().navigate(1,1,{length:1});await pause(20);});
  await press('Backspace');
  assert.equal(content(),'','emptying final paragraph yields empty source');
  await act(async()=>{app.markdownHistory();await pause(20);});
  assert.equal(content(),'D','undo restores final paragraph');

  await setSource('Keep 1\n\n\n\nKeep 2\n\nEdit');
  await act(async()=>{app.getVisualEditor().navigate(7,5);await pause(20);});
  await typeText('ed');
  assert.equal(content(),'Keep 1\n\n\n\nKeep 2\n\nEdited','untouched intentional blank lines remain untouched');

  // Round 3: List/blockquote exits, soft-break paragraph splitting/deletion, and Shift+Enter hard breaks
  await setSource('- item 1\n- item 2\n\nPara 2');
  await act(async()=>{app.getVisualEditor().navigate(2,9);await pause(20);});
  await press('Enter');
  await press('Enter');
  assert.equal(content(),'* item 1\n* item 2\n\nPara 2','exiting bullet list before paragraph leaves one blank line');
  await typeText('After');
  assert.equal(content(),'* item 1\n* item 2\n\nAfter\n\nPara 2','typing after exiting bullet list inserts exact single blank lines');

  await setSource('- a\n- b\n- c');
  await act(async()=>{app.getVisualEditor().navigate(2,4);await pause(20);});
  await press('Enter');
  await press('Enter');
  assert.equal(content(),'* a\n* b\n\n* c','exiting bullet list in the middle leaves one blank line');
  await typeText('Mid');
  assert.equal(content(),'* a\n* b\n\nMid\n\n* c','typing after mid-list exit keeps single blank lines');

  await setSource('> quote\n\nPara 2');
  await act(async()=>{app.getVisualEditor().navigate(1,8);await pause(20);});
  await press('Enter');
  await press('Enter');
  assert.equal(content(),'> quote\n\nPara 2','exiting blockquote leaves one blank line');

  await setSource('line 1\nline 2\nline 3\n\nPara 2\n');
  await act(async()=>{app.getVisualEditor().navigate(2,7);await pause(20);});
  await press('Enter');
  assert.equal(content(),'line 1\nline 2\n\nline 3\n\nPara 2\n','Enter before soft break does not leave an extra leading newline');
  await act(async()=>{app.markdownHistory();await pause(20);});
  assert.equal(content(),'line 1\nline 2\nline 3\n\nPara 2\n','undo restores soft-break split atomically');
  await act(async()=>{app.getVisualEditor().navigate(3,1);await pause(20);});
  await press('Enter');
  assert.equal(content(),'line 1\nline 2\n\nline 3\n\nPara 2\n','Enter right after soft break does not leave an extra trailing newline');

  await setSource('Para 1\n\nPara 2');
  await act(async()=>{app.getVisualEditor().navigate(1,7);await pause(20);});
  await press('Enter',{shiftKey:true});
  assert.equal(content(),'Para 1<br>\n\nPara 2','explicit Shift+Enter still persists <br>');
  await press('Enter',{shiftKey:true});
  assert.equal(content(),'Para 1\n\nPara 2','second Shift+Enter exits to clean empty paragraph without extra blank lines');

  // Round 4: Footnote projection (applyBlockProjection) and CRLF fidelity
  await setSource('Para 1\n\nPara 2\n\nPara 3\n\n[^1]: note');
  await act(async()=>{app.getVisualEditor().navigate(5,1);await pause(20);});
  await press('Backspace');
  assert.equal(content(),'Para 1\n\nPara 2Para 3\n\n[^1]: note','merging paragraphs in footnote document keeps single blank lines');
  await act(async()=>{app.getVisualEditor().navigate(1,7);await pause(20);});
  await press('Enter');
  assert.equal(content(),'Para 1\n\nPara 2Para 3\n\n[^1]: note','Enter in footnote document keeps source clean');
  await typeText('Mid');
  assert.equal(content(),'Para 1\n\nMid\n\nPara 2Para 3\n\n[^1]: note','typing into empty paragraph in footnote document separates cleanly from following block');

  await setSource('Para 1[^a]\n\n[^a]: Foot A\n\nPara 2\n');
  await act(async()=>{app.getVisualEditor().navigate(5,1);await pause(20);});
  await press('Backspace');
  assert.equal(content(),'Para 1[^a]Para 2\n\n[^a]: Foot A\n','merging body across interleaved footnote keeps footnote bytes and single blank line');

  await setSource('Win 1\r\n\r\nWin 2\r\n\r\nWin 3\r\n');
  await act(async()=>{app.getVisualEditor().navigate(3,1,{length:5});await pause(20);});
  await press('Backspace');
  await press('Backspace');
  assert.equal(content(),'Win 1\r\n\r\nWin 3\r\n','CRLF block deletion keeps single CRLF blank line and trailing CRLF');
  await act(async()=>{app.getVisualEditor().navigate(3,6);await pause(20);});
  await press('Enter');
  await typeText('Win 4');
  assert.equal(content(),'Win 1\r\n\r\nWin 3\r\n\r\nWin 4\r\n','CRLF EOF Enter + type keeps exact CRLF single blank line');
 });
 await test('reading-only visits defer source views and preserve the cursor on first source edit',async()=>{
  const value=Array.from({length:180},(_,index)=>'Paragraph '+(index+1)).join('\n\n')+'\n';
  await act(async()=>{
   store.setState({tabs:[{id:'c',filePath:'/generated/c.md',content:value,savedContent:value}],activeId:'c',markdownMode:'visual'});
   root.render(React.createElement(app.EditorPane));
   await pause(120);
  });
  assert.equal(app.getVisualEditor()?.tabId,'c');
  assert.equal(document.querySelector('.cm-editor'),null,'visual-only file does not allocate a source view');
  await act(async()=>app.getVisualEditor().navigate(239,3));
  const cursor=store.getState().tabPositions.c?.cursor;
  assert.ok(cursor>1000);
  await act(async()=>{store.setState({markdownMode:'source'});await pause(120);});
  const sourceView=app.getActiveView();
  assert.ok(sourceView);
  assert.equal(sourceView.state.selection.main.head,cursor);
  assert.equal(sourceView.state.doc.toString(),value);
  await act(async()=>{store.setState({markdownMode:'visual'});await pause(120);});
  await act(async()=>{store.setState({markdownMode:'source'});await pause(120);});
  assert.equal(app.getActiveView(),sourceView,'an already visited source view is retained');
 });
 await test('Round 1: CRLF linkage, IME echo, embedded input flush, formatOnSave undo and HTML preview isolation',async()=>{
  const crlf='Line 1\r\n\r\nLine 2\r\n\r\nLine 3\r\n';
  await act(async()=>{
   store.setState({
    tabs:[
     {id:'r1',filePath:'/generated/r1.md',content:crlf,savedContent:crlf},
     {id:'r1h',filePath:'/generated/r1.html',content:'<h1>HTML</h1>',savedContent:'<h1>HTML</h1>'},
    ],
    activeId:'r1',markdownMode:'source',previewMaximized:true,formatOnSave:false,
   });
   root.render(React.createElement(app.EditorPane));
   await pause(150);
  });
  const getR1=()=>store.getState().tabs.find(t=>t.id==='r1');
  assert.equal(getR1().content,crlf,'opening CRLF in source keeps exact CRLF');
  assert.equal(getR1().content,getR1().savedContent,'untouched CRLF file stays clean');
  const cm=app.getActiveView();
  assert.ok(cm,'source CodeMirror view mounted');
  const targetOffset=crlf.indexOf('Line 3');
  // Edit in Source and move cursor to Line 3
  await act(async()=>{
   cm.dispatch({changes:{from:cm.state.doc.length,insert:'Line 4\n'},selection:{anchor:cm.state.doc.toString().indexOf('Line 3')}});
   await pause(60);
  });
  assert.equal(getR1().content,'Line 1\r\n\r\nLine 2\r\n\r\nLine 3\r\nLine 4\r\n','source edit preserves CRLF line endings');
  await act(async()=>{store.setState({markdownMode:'visual'});await pause(160);});
  assert.equal(getR1().content,'Line 1\r\n\r\nLine 2\r\n\r\nLine 3\r\nLine 4\r\n','Source->Visual switch keeps CRLF intact');
  assert.ok(globalThis.mdVerifyVisualView.state.selection.head>10,'Source->Visual lands caret near Line 3');
  // Undo & redo across Visual/Source boundary with CRLF
  await act(async()=>{app.markdownHistory();await pause(60);});
  assert.equal(getR1().content,crlf,'undo restores exact CRLF document');
  await act(async()=>{app.markdownHistory(true);await pause(60);});
  assert.equal(getR1().content,'Line 1\r\n\r\nLine 2\r\n\r\nLine 3\r\nLine 4\r\n','redo restores exact CRLF edit');
  await act(async()=>{store.setState({markdownMode:'source'});await pause(120);});
  assert.equal(getR1().content,'Line 1\r\n\r\nLine 2\r\n\r\nLine 3\r\nLine 4\r\n','Visual->Source keeps exact CRLF');
  assert.ok(targetOffset>0);
  // Same-content echo must not abort active IME composition
  const sess=app.markdownSession('r1-ime','hello');
  sess.beginComposition('visual');
  assert.equal(sess.composing,true);
  assert.equal(sess.commit('hello','source'),false,'same-content commit is no-op');
  assert.equal(sess.composing,true,'same-content echo does not abort active composition');
  sess.endComposition();
  // Uncommitted embedded inputs (code language + inline LaTeX) flush on flushDocument
  const embedSrc='Inline $x$ end\n\n```js\nconst a = 1;\n```\n';
  await act(async()=>{
   store.setState({tabs:[{id:'r1e',filePath:'/generated/r1e.md',content:embedSrc,savedContent:embedSrc}],activeId:'r1e',markdownMode:'visual'});
   root.render(React.createElement(app.Visual,{tabId:'r1e',theme:'light'}));
   await pause(150);
  });
  const view=globalThis.mdVerifyVisualView;
  let mathPos=-1;
  view.state.doc.descendants((n,p)=>{if(n.type.name==='math_inline'&&mathPos<0)mathPos=p;});
  assert.ok(mathPos>=0,'math_inline node found');
  await act(async()=>{view.dispatch(view.state.tr.setSelection(app.NodeSelection.create(view.state.doc,mathPos)));await pause(40);});
  const latexInput=document.querySelector('.milkdown-latex-inline-edit input');
  assert.ok(latexInput,'document-local inline latex tooltip input shown');
  await act(async()=>{latexInput.value='y^2';await pause(10);});
  const langInput=document.querySelector('.md-code-bar input');
  assert.ok(langInput,'code language input rendered');
  await act(async()=>{langInput.value='ts';await pause(10);});
  await act(async()=>{app.flushDocument('r1e');await pause(40);});
  const flushed=store.getState().tabs.find(t=>t.id==='r1e').content;
  assert.match(flushed,/\$y\^2\$/,'flushDocument commits uncommitted inline LaTeX input');
  assert.match(flushed,/```ts\n/,'flushDocument commits uncommitted code language input');
  // formatOnSave preserves undo stack & externalChange forces disk write even when content === savedContent
  const unformatted='para 1   \n\n\npara 2\n';
  const beforeWrites=writes.length;
  await act(async()=>{
   store.setState({tabs:[{id:'r1s',filePath:'/generated/r1s.md',content:unformatted,savedContent:unformatted,externalChange:'disk'}],activeId:'r1s',markdownMode:'source',formatOnSave:true});
   await app.saveFile();
   await pause(30);
  });
  assert.ok(writes.length>beforeWrites,'saveFile writes when externalChange is present even if clean');
  const savedAfterFormat=store.getState().tabs.find(t=>t.id==='r1s').content;
  if(savedAfterFormat!==unformatted){
   await act(async()=>{app.markdownHistory(false,'r1s');await pause(30);});
   assert.equal(store.getState().tabs.find(t=>t.id==='r1s').content,unformatted,'formatOnSave commit is undoable');
  }
  store.setState({formatOnSave:false,previewMaximized:false});
 });
 await test('Round 2: footnote/HTML ordering, shorthand nesting, inline HTML/dollars, CJK/astral, fences, TOML & table/callout fidelity',async()=>{
  // Footnote before raw HTML block stays ordered and editable without corruption
  const fnRaw='Body[^1]\n\n[^1]: Note text\n\n<div class="box">raw</div>\n\nTail\n';
  await act(async()=>{
   store.setState({tabs:[{id:'r2',filePath:'/generated/r2.md',content:fnRaw,savedContent:fnRaw}],activeId:'r2',markdownMode:'visual'});
   root.render(React.createElement(app.Visual,{tabId:'r2',theme:'light'}));
   await pause(150);
  });
  const getR2=()=>store.getState().tabs.find(t=>t.id==='r2').content;
  await act(async()=>{
   const v=globalThis.mdVerifyVisualView;
   v.dispatch(v.state.tr.insertText(' edited',5));
   await pause(40);
  });
  assert.ok(getR2().includes('[^1]: Note text')&&getR2().includes('<div class="box">raw</div>')&&getR2().includes('Body edited'),
   'footnote + raw HTML edit preserves both blocks cleanly');
  // Nested formatting in ~sub~ / ^sup^ preserves inner bold/italic via <sub>/<sup> fallback (never drops text)
  const subSrc='H~a2~O and x^mn^ plain\n';
  await act(async()=>{store.getState().setContent(subSrc,'r2','command');await pause(120);});
  await act(async()=>{
   const v=globalThis.mdVerifyVisualView;
   const text=v.state.doc.textBetween(1,v.state.doc.content.size-1);
   const i2=1+text.indexOf('2');
   const inPos=1+text.indexOf('n',i2+4);
   v.dispatch(v.state.tr
    .addMark(i2,i2+1,v.state.schema.marks.strong.create())
    .addMark(inPos,inPos+1,v.state.schema.marks.emphasis.create()));
   await pause(40);
  });
  const subOut=getR2();
  assert.ok(subOut.includes('<sub>a**2**</sub>')&&/<sup>m[*_]n[*_]<\/sup>/.test(subOut),`nested sub/sup preserves inner marks: ${subOut}`);
  // Uppercase COLOR:, empty <>, inline code & URL with $, escaped \: and \^
  const inlineSrc='<span style="COLOR: red">Red</span> <> `$5` and `$10` [p](https://example.com/?a=$1&b=$2) \\:smile: \\^2^\n';
  await act(async()=>{store.getState().setContent(inlineSrc,'r2','command');await pause(120);});
  assert.equal(document.querySelectorAll('.md-raw-block').length,0,'uppercase COLOR, empty <>, code/URL dollars stay directly editable');
  await act(async()=>{
   const v=globalThis.mdVerifyVisualView;
   v.dispatch(v.state.tr.insertText(' ok',v.state.doc.content.size-1));
   await pause(40);
  });
  assert.ok(getR2().includes('COLOR: red')&&getR2().includes('`$5`')&&getR2().includes('\\:smile:'),`inline fidelity preserved: ${getR2()}`);
  // Astral Unicode emoji / CJK Ext-B inside strong/em does not break surrogate pairs
  const astral='**😀测试** and **𠀀字** tail\n';
  await act(async()=>{store.getState().setContent(astral,'r2','command');await pause(120);});
  assert.ok(document.querySelector('.ProseMirror strong')?.textContent.includes('😀测试'),'astral emoji bold renders');
  // Fenced ```latex stays code_block (not converted to $$), while $$ stays math; normalizeMarkdownFences skips \alpha & ~~~
  assert.equal(app.normalizeMarkdownFences('Text \\alpha\n\n~~~js\nconst x = 1;\n~~~\n'),'Text \\alpha\n\n~~~js\nconst x = 1;\n~~~\n','normalizeMarkdownFences leaves \\alpha and ~~~ untouched');
  const latexFence='```latex\nx^2\n```\n\n$$\ny^2\n$$\n';
  await act(async()=>{store.getState().setContent(latexFence,'r2','command');await pause(120);});
  await act(async()=>{
   const v=globalThis.mdVerifyVisualView;
   v.dispatch(v.state.tr.insertText(' ',v.state.doc.child(0).nodeSize-1));
   await pause(40);
  });
  assert.ok(getR2().includes('```latex\n')&&getR2().includes('$$\n'),`fenced latex and $$ block stay distinct: ${getR2()}`);
  // TOML frontmatter in Preview
  const tomlHtml=await app.renderMarkdown('+++\ntitle = "T"\n+++\n\n# Heading\n',{theme:'light'});
  assert.ok(!tomlHtml.includes('title = "T"')&&tomlHtml.includes('Heading'),'TOML frontmatter stripped in Preview');
  // Table cell \\|, \\<br>, heading <br> and emoji heading anchor ID
  const edgeSrc='# 🚀 Launch\n\n# Title<br>Sub\n\n| Col |\n| --- |\n| a\\\\\\|b |\n';
  await act(async()=>{store.getState().setContent(edgeSrc,'r2','command');await pause(120);});
  const h1=document.querySelector('.ProseMirror h1');
  assert.ok(h1?.id&&h1.id.includes('launch'),`emoji heading generates stable id: ${h1?.id}`);
  assert.ok((await app.renderMarkdown('# 🚀 Launch\n',{theme:'light'})).includes(`id="${h1.id}"`),'Visual and Preview emoji heading IDs match');
 });
 await test('Round 3: table paste tiling, empty image editability, wrap("$") inline math, inputAssist and markdownTableKeymap',async()=>{
  // Empty ![]() image inputs become enabled once editor leaves initial readonly=true
  await act(async()=>{
   store.setState({tabs:[{id:'r3',filePath:'/generated/r3.md',content:'![]()\n',savedContent:'![]()\n'}],activeId:'r3',markdownMode:'visual'});
   root.render(React.createElement(app.Visual,{tabId:'r3',readonly:false,theme:'light'}));
   await pause(150);
  });
  const imgInputs=[...document.querySelectorAll('.ProseMirror input')];
  if(imgInputs.length) assert.ok(imgInputs.every(i=>!i.disabled),'empty image inputs are enabled when editor is editable');
  // wrap("$") on empty selection creates math_inline with NodeSelection and opens document-local tooltip
  await act(async()=>{store.getState().setContent('Hello \n','r3','command');await pause(120);});
  await act(async()=>{
   app.getVisualEditor().navigate(1,7);
   app.getVisualEditor().wrap('$','$');
   await pause(50);
  });
  assert.ok(globalThis.mdVerifyVisualView.state.selection instanceof app.NodeSelection,'wrap("$") selects new empty math_inline');
  assert.ok(document.querySelector('.milkdown-latex-inline-edit input'),'inline LaTeX tooltip opens for wrap("$")');
  // Multi-row header+body table paste tiles cleanly and header-only table grows rows
  const hdrOnly='| A | B |\n| --- | --- |\n';
  await act(async()=>{store.getState().setContent(hdrOnly,'r3','command');await pause(120);});
  const v=globalThis.mdVerifyVisualView;
  let firstCell=-1;
  v.state.doc.descendants((n,p)=>{if(n.type.name==='table_header'&&firstCell<0)firstCell=p+2;});
  assert.ok(firstCell>0,'header cell found');
  await act(async()=>{
   v.dispatch(v.state.tr.setSelection(app.TextSelection.create(v.state.doc,firstCell)));
   const ev=new Event('paste',{bubbles:true,cancelable:true});
   Object.defineProperty(ev,'clipboardData',{value:{
    types:['text/plain'],
    getData:t=>t==='text/plain'?'H1\tH2\nR1\tR2\nR3\tR4':'',
    items:[],files:[],
   }});
   v.dom.dispatchEvent(ev);
   await pause(50);
  });
  const tblOut=store.getState().tabs.find(t=>t.id==='r3').content;
  assert.ok(tblOut.includes('H1')&&tblOut.includes('R1')&&tblOut.includes('R3'),`header-only table grows rows on TSV paste: ${tblOut}`);
  // markdownTableKeymap ignores shell pipes and handles escaped \| inside real tables
  const shellHost=document.createElement('div');document.body.append(shellHost);
  const cmShell=new app.CodeMirrorView({parent:shellHost,state:app.CodeMirrorState.create({doc:'cat a | grep b\n',selection:{anchor:4}})});
  assert.equal(app.tableNextCell(cmShell),false,'Tab does not hijack non-table shell pipe line');
  cmShell.destroy();
  const cmTbl=new app.CodeMirrorView({parent:shellHost,state:app.CodeMirrorState.create({doc:'| A | B |\n| --- | --- |\n| x \\| y | z |\n',selection:{anchor:25}})});
  assert.equal(app.tableNextCell(cmTbl),true,'Tab navigates across escaped pipe cell in real GFM table');
  cmTbl.destroy();
  shellHost.remove();
 });
 await test('Round 4: isolated iframe inline LaTeX tooltip & math_inline ownerDocument isolation',async()=>{
  await act(async()=>{
   store.setState({tabs:[{id:'r4',filePath:'/generated/r4.md',content:'Formula $x+1$ done\n',savedContent:'Formula $x+1$ done\n'}],activeId:'r4',markdownMode:'visual'});
   root.render(React.createElement(app.VisualFrame,{active:true},React.createElement(app.Visual,{tabId:'r4',theme:'light'})));
   await pause(200);
  });
  const owner=document.querySelector('iframe').contentDocument;
  owner.defaultView.HTMLElement.prototype.scrollTo=HTMLElement.prototype.scrollTo;
  owner.defaultView.Range.prototype.getClientRects=window.Range.prototype.getClientRects;
  owner.defaultView.Range.prototype.getBoundingClientRect=window.Range.prototype.getBoundingClientRect;
  const mathSpan=owner.querySelector('[data-type="math_inline"]');
  assert.ok(mathSpan,'math_inline rendered inside iframe');
  assert.equal(mathSpan.ownerDocument,owner,'math_inline DOM belongs to iframe document');
  const v=globalThis.mdVerifyVisualView;
  let mathPos=-1;
  v.state.doc.descendants((n,p)=>{if(n.type.name==='math_inline'&&mathPos<0)mathPos=p;});
  await act(async()=>{v.dispatch(v.state.tr.setSelection(app.NodeSelection.create(v.state.doc,mathPos)));await pause(40);});
  const frameInput=owner.querySelector('.milkdown-latex-inline-edit input');
  assert.ok(frameInput,'inline LaTeX tooltip mounts inside iframe document');
  assert.equal(document.querySelector('.milkdown-latex-inline-edit'),null,'inline LaTeX tooltip does not leak into host document');
  await act(async()=>{
   frameInput.value='z^3';
   frameInput.dispatchEvent(new owner.defaultView.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
   await pause(40);
  });
  assert.equal(store.getState().tabs.find(t=>t.id==='r4').content,'Formula $z^3$ done\n','iframe inline LaTeX Enter commits to source');
  await act(async()=>root.render(null));
 });
 await test('Round 5: PreviewScrollIndex nested td offsets, GotoSymbol frontmatter/fences/untitled, MarkdownSearch regex-m & wholeWord, prevBookmark mid-line',async()=>{
  // PreviewScrollIndex accumulates offsetParent inside root for <td>-nested markers
  const scrollRoot=document.createElement('div');
  const table=document.createElement('table');
  const td=document.createElement('td');
  td.setAttribute('data-line','5');
  table.append(td);scrollRoot.append(table);
  Object.defineProperty(table,'offsetParent',{value:scrollRoot});
  Object.defineProperty(table,'offsetTop',{value:120});
  Object.defineProperty(td,'offsetParent',{value:table});
  Object.defineProperty(td,'offsetTop',{value:35});
  const idx=new app.PreviewScrollIndex(scrollRoot);
  assert.deepEqual(idx.read().tops,[155],'td-nested data-line reports cumulative offset relative to root');
  idx.destroy();
  // extractSymbols: untitled markdown, skips YAML/TOML frontmatter & fences, allows 0-3 spaces
  const symSrc='---\ntitle: # Not Heading\n---\n\n  # Real H1\n\n```md\n# Fenced\n```\n\n~~~md\n# Tilde Fenced\n~~~\n\n## Real H2\n';
  const syms=app.extractSymbols(null,symSrc);
  assert.deepEqual(syms.map(s=>s.name),['Real H1','Real H2'],'extractSymbols works for untitled MD and skips frontmatter/fences');
  // MarkdownSearch regex multiline `m` flag and wholeWord next to punctuation
  const searchSrc='alpha\nfoo\nbar\n\n(foo)中文foo\n';
  await act(async()=>{
   store.setState({tabs:[{id:'r5',filePath:'/generated/r5.md',content:searchSrc,savedContent:searchSrc}],activeId:'r5',markdownMode:'visual'});
   root.render(React.createElement(app.Visual,{tabId:'r5',theme:'light'}));
   await pause(150);
  });
  const searcher=new app.MarkdownSearch();
  const doc=globalThis.mdVerifyVisualView.state.doc;
  const regexMatches=searcher.find(doc,'^foo$',{regex:true});
  assert.equal(regexMatches.length,1,'regex ^foo$ matches middle line via m flag');
  const wwMatches=searcher.find(doc,'foo',{wholeWord:true});
  assert.equal(wwMatches.length,2,'wholeWord matches standalone foo and (foo) without matching inside 中文foo');
  // prevBookmark jumps to previous bookmark when caret is mid-line on a bookmarked line
  const bmHost=document.createElement('div');document.body.append(bmHost);
  const cmBm=new app.CodeMirrorView({parent:bmHost,state:app.CodeMirrorState.create({doc:'first line\nsecond line\nthird line\n',extensions:[app.bookmarkExtension()]})});
  cmBm.dispatch({selection:{anchor:0}});app.toggleBookmark(cmBm);
  cmBm.dispatch({selection:{anchor:11}});app.toggleBookmark(cmBm);
  // Caret mid-line on line 2 (bookmarked at pos 11, caret at pos 15)
  cmBm.dispatch({selection:{anchor:15}});
  app.prevBookmark(cmBm);
  assert.equal(cmBm.state.selection.main.head,0,'prevBookmark from mid-line on bookmarked line moves to previous bookmark');
  cmBm.destroy();
  bmHost.remove();
 });
 assert.deepEqual(runtimeErrors,[]);
 console.log(`${passed} live component groups passed (isolated IPC, no native acceptance)`);
} finally {
 await act(async()=>root.unmount());dom.window.close();
}
