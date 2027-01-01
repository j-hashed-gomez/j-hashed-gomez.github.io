// What is left if the last scene cannot run: the answer as plain text, all of it. The one
// thing this page must never fail to show.
import { httpResponse } from './10-arrival.response.js';

let node = null;

export function showPlain(data, lang) {
  if (node?.dataset.lang === lang) return;
  hidePlain();
  const { head, body } = httpResponse(data, lang);
  node = document.createElement('pre');
  node.id = 'plain';
  node.className = 'scrolls';
  node.tabIndex = 0;
  node.dataset.lang = lang;
  node.textContent = head.replace(/\r/g, '') + body.replace(/\r/g, '');
  node.style.cssText = 'position:fixed;z-index:1;left:8px;right:8px;top:var(--head,70px);bottom:var(--foot,84px);max-width:760px;margin:0 auto;'
    + 'overflow:auto;white-space:pre-wrap;overflow-wrap:break-word;padding:14px 16px;font:13px/1.5 var(--mono);color:var(--ink);'
    + 'background:rgba(3,7,20,.94);border:1px solid rgba(160,200,255,.25);color-scheme:dark';
  document.body.insertBefore(node, document.getElementById('hex'));
}

export function hidePlain() {
  node?.remove();
  node = null;
}
