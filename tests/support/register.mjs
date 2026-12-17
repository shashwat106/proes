// Lets Node's own test runner load the app's TypeScript: resolves "@/..." to src/ and adds the .ts extension.
import { register } from "node:module";
register("./resolve.mjs", import.meta.url);
