// The button "download jose.pcap". Phase 6 fills this file and nothing else has to change:
// set READY to true and make downloadCapture build the file and hand it to the browser.
//
// session: { lang, data, history }
//   history  every decision of the visit, by key ('dport5': { value, at }, …)
// The response frames to put in the capture come from 10-arrival.response.js
// (responseFrames), and the root cause goes hidden inside it.
export const READY = false;

export function downloadCapture() {
  return false;
}
