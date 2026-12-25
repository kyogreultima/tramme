// Before any test (plan E6): a run that requires Chrome (TRAMME_REQUIRE_CHROME=1, the CI) fails at
// once when none is found, rather than skip every test that draws and stay green.
import { chromeRequired } from './packages/cli/src/browser.ts';

export default function setup() {
  const missing = chromeRequired();
  if (missing) throw new Error(missing);
}
