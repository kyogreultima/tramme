// A failure of the assistant known by its message only (a companion's, a
// turn's last): whether it passes by itself, or waits for the user. Shared by
// the server session (what to try again) and the scenes built apart (when to
// stop rather than fail every scene left).

/** a failure, as its message tells, that waits for the user: a quota or a plan used up, a key or a login refused */
const LASTING = /quota|insufficient|billing|credit|usage limit|limit reached|hit your ([\w-]+ )?limit|exceeded your|subscription|upgrade|unauthori[sz]ed|forbidden|invalid.{0,20}(key|token)|api.?key|authenticat|log ?in|\b40[1-3]\b/i;
/** a failure, as its message tells, that passes: the network, a busy or failing server, an answer cut short */
const PASSING = /network|fetch|connect|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket|timed? ?out|timeout|overload|busy|unavailable|temporar|stream|interrupted|interromp|reset|rate.?limit|\b(429|5\d\d)\b|does not answer|ne répond pas/i;

/** whether a failure is worth a new attempt later */
export const passes = (message: string) => !LASTING.test(message) && PASSING.test(message);
/** whether a failure waits for the user (a quota or a plan used up, a key refused): nothing more can run until it is settled */
export const lasting = (message: string) => LASTING.test(message);
