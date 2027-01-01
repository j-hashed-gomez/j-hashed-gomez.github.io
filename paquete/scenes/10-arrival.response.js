// The answer to GET /jose: a real HTTP/1.1 response whose body is the CV as plain text,
// built from resume-data.js (nothing is copied here). The screen shows these lines (the
// email and the two addresses as links under them) and the capture of phase 6 puts these very bytes on the wire.
import { ADDR, REQUEST, ethernetFrame, ascii } from '../core/packet.js';

const HEAD = {
  es: { path: 'TRAYECTORIA', jobs: 'EXPERIENCIA', about: 'SOBRE MÍ', projects: 'PROYECTOS', decisions: 'Decisiones técnicas', certs: 'CERTIFICACIONES', train: 'FORMACIÓN', lang: 'IDIOMAS', skills: 'COMPETENCIAS', remote: 'Remoto', hours: 'h' },
  en: { path: 'CAREER', jobs: 'EXPERIENCE', about: 'ABOUT', projects: 'PROJECTS', decisions: 'Technical decisions', certs: 'CERTIFICATIONS', train: 'TRAINING', lang: 'LANGUAGES', skills: 'SKILLS', remote: 'Remote', hours: 'h' },
};

// The body as [kind, text] lines; the kind only chooses how a line looks on screen.
export function cvLines(data, lang) {
  const h = HEAD[lang];
  const m = data.meta;
  const out = [];
  const add = (kind, text) => out.push([kind, text]);
  const section = (title) => { add('gap', ''); add('section', title); };
  add('name', m.name);
  add('role', m.role[lang]);
  add('meta', [lang === 'es' ? m.location.replace('Spain', 'España') : m.location, m.remote ? h.remote : null, m.b2b ? 'B2B' : null].filter(Boolean).join(' · '));
  for (const line of [m.email, m.linkedin, m.github]) if (line) add('meta', line);
  section(h.path);
  for (const job of data.experience) add('stop', `${job.start.slice(0, 4)}  ${job.company} · ${job.title[lang]}`);
  section(h.jobs);
  data.experience.forEach((job, i) => {
    if (i) add('gap', '');
    add('job', job.title[lang]);
    add('company', `${job.company} · ${job.period[lang]}`);
    add('text', job.description[lang]);
    for (const b of job.bullets?.[lang] ?? []) add('bullet', `- ${b}`);
    add('stack', job.stack.join(', '));
  });
  // as the published CV shows them
  if (data.projects?.length) section(h.projects);
  (data.projects ?? []).forEach((p, i) => {
    if (i) add('gap', '');
    add('job', p.title[lang]);
    if (p.status) add('company', p.status[lang]);
    add('text', p.description[lang]);
    for (const b of p.bullets?.[lang] ?? []) add('bullet', `- ${b}`);
    if (p.decisions?.[lang]?.length) add('text', `${h.decisions}:`);
    for (const d of p.decisions?.[lang] ?? []) add('bullet', `- ${d}`);
    add('stack', p.stack.join(', '));
    if (p.link) add('meta', p.link);
  });
  section(h.about);
  for (const p of data.about[lang]) add('text', p);
  section(h.certs);
  for (const c of data.certifications) add('text', `${c.year}  ${c.name}`);
  section(h.train);
  for (const t of data.trainings) add('text', `${t.name[lang]} · ${t.provider} · ${t.hours} ${h.hours}`);
  section(h.lang);
  for (const l of data.languages) add('text', `${l.name[lang]}: ${l.level[lang]}`);
  section(h.skills);
  for (const g of data.skills[lang]) add('text', `${g.group}: ${g.items.join(', ')}`);
  return out;
}

export function httpResponse(data, lang) {
  const lines = cvLines(data, lang);
  const body = lines.map((l) => l[1]).join('\r\n') + '\r\n';
  const bodyBytes = new TextEncoder().encode(body);
  const status = 'HTTP/1.1 200 OK';
  const headers = [
    ['Content-Type', 'text/plain; charset=utf-8'],
    ['Content-Language', lang],
    ['Content-Length', String(bodyBytes.length)],
    ['Connection', 'close'],
  ];
  const head = [status, ...headers.map(([k, v]) => `${k}: ${v}`)].join('\r\n') + '\r\n\r\n';
  const headBytes = ascii(head);
  return { status, headers, head, body, lines, bytes: [...headBytes, ...bodyBytes] };
}

export const MSS = 1460;

// The response as it leaves the server behind the balancer: one TCP segment per MSS.
export function responseFrames(data, lang) {
  const { bytes } = httpResponse(data, lang);
  const frames = [];
  for (let at = 0, n = 0; at < bytes.length; at += MSS, n++) {
    const payload = bytes.slice(at, at + MSS);
    const f = ethernetFrame({ payload, src: ADDR.server, dst: ADDR.client, sport: 80, dport: 49152,
      seq: 2026 + at, ack: 1986 + REQUEST.length, flags: at + MSS >= bytes.length ? 0x18 : 0x10, id: 2026 + n });
    // the reply goes back the way the request came
    f.eth.splice(0, 12, ...ADDR.clientMac, ...ADDR.gatewayMac);
    const layers = [];
    const out = [];
    for (const [name, b] of [['Ethernet', f.eth], ['IPv4', f.ip], ['TCP', f.tcp], ['HTTP', f.payload]]) {
      layers.push({ name, start: out.length, length: b.length });
      for (const x of b) out.push(x);
    }
    frames.push({ encoding: 'ip', bytes: out, layers });
  }
  const total = frames.length;
  frames.forEach((p, n) => {
    p.note = { es: `respuesta · 200 OK · segmento ${n + 1} de ${total}`, en: `response · 200 OK · segment ${n + 1} of ${total}` };
  });
  return frames;
}
