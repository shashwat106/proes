import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "@/lib/request/client-ip";
import { deviceLabel } from "@/lib/utils/device";

const from = (h: Record<string, string>) => (name: string) => h[name] ?? null;

test("live: the address is DigitalOcean's do-connecting-ip, never the x-forwarded-for a visitor can write", () => {
  assert.equal(clientIp(from({ "do-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4" }), true), "203.0.113.7");
  assert.equal(clientIp(from({ "do-connecting-ip": "2001:db8::7" }), true), "2001:db8::7");
  assert.equal(clientIp(from({ "x-forwarded-for": "1.2.3.4" }), true), null);
});

test("this computer: the first x-forwarded-for address, without the IPv4-in-IPv6 prefix", () => {
  assert.equal(clientIp(from({ "x-forwarded-for": "192.168.1.9, 10.0.0.1" }), false), "192.168.1.9");
  assert.equal(clientIp(from({ "x-forwarded-for": "::ffff:127.0.0.1" }), false), "127.0.0.1");
  assert.equal(clientIp(from({ "x-forwarded-for": "::1" }), false), "::1");
});

test("anything that is not an address is dropped, so it cannot reach a header or the database", () => {
  for (const bad of ["", "unknown", "1.2.3", "1.2.3.4\r\nx: y", "'; drop table projects; --", "1.2.3.4/8"])
    assert.equal(clientIp(from({ "do-connecting-ip": bad }), true), null, bad);
  assert.equal(clientIp(from({}), false), null);
});

test("deviceLabel names the browser and system people know", () => {
  const w = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
  assert.equal(deviceLabel(w), "Chrome on Windows");
  assert.equal(deviceLabel(`${w} Edg/140.0`), "Edge on Windows");
  assert.equal(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"), "Safari on iPhone");
  assert.equal(deviceLabel("Mozilla/5.0 (Linux; Android 15; SM-S938B) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36"), "Chrome on Android");
  assert.equal(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/140.0"), "Firefox on Mac");
  assert.equal(deviceLabel("curl/8.0"), "Unknown device");
  assert.equal(deviceLabel(null), "Unknown device");
});
