// The only place where the capture reaches into the scenes. Each entry gives the frames a
// scene puts on the wire, the same ones it shows.
import { session } from '../scenes/03-valnera.smtp.js';
import { WINDOW } from '../scenes/03-valnera.plan.js';
import { responseFrames } from '../scenes/10-arrival.response.js';

export default {
  // 2008: the whole SMTP dialogue, attempts and refusals included
  mail: (decision) => session(decision && { ...decision, by: 'visitor', at: decision.at ?? WINDOW }),
  // 2022 and 2025: (decision) => [{ at (seconds), bytes }]. Until those scenes are merged the
  // capture only tells what happened there. To join them:
  //   import { capture as city } from '../scenes/08-city.wire.js';
  //   import { capture as fleet } from '../scenes/09-fleet.wire.js';
  city: null,
  fleet: null,
  // 2026: the answer, as the last scene shows it
  response: responseFrames,
};
