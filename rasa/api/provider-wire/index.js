// rasa-provider-codec owns the canonical RPF2 grammar. The browser performs
// exactly one bounded read before a provider call and one bounded write after.
export { decodeProviderRequest } from "./read.js";
export { encodeProviderResponse } from "./write.js";
