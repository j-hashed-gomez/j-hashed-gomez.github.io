// The button "download jose.pcap" (and the console's tcpdump). The file is built in the
// browser and handed over as a local Blob: nothing is sent anywhere.
//
// session: { lang, data, history }
//   history  every decision of the visit, by key ('dport5': { value, at }, …)
//   seen     the stages (0 to 9) the visitor has been on; without it, all of them
import { buildCapture } from '../capture/build.js';

export const READY = true;

export function downloadCapture(session) {
  if (typeof document === 'undefined') return false;
  const url = URL.createObjectURL(new Blob([buildCapture(session)], { type: 'application/x-pcapng' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'jose.pcap';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
