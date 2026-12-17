import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve as resolvePath } from "node:path";

const SRC = resolvePath(dirname(fileURLToPath(import.meta.url)), "../../src");
const withExt = (p) => [p, `${p}.ts`, `${p}.tsx`, `${p}/index.ts`].find((c) => existsSync(c) && !c.endsWith("/")) ?? p;

export async function resolve(spec, ctx, next) {
  if (spec.startsWith("@/")) return next(pathToFileURL(withExt(resolvePath(SRC, spec.slice(2)))).href, ctx);
  if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith("file:") && !/\.\w+$/.test(spec)) {
    return next(pathToFileURL(withExt(resolvePath(dirname(fileURLToPath(ctx.parentURL)), spec))).href, ctx);
  }
  return next(spec, ctx);
}
