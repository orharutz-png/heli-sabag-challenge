import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve";
import demoPrelaunch from "../../config/demos/demo-prelaunch.config";
import demoPrelaunchWa from "../../config/demos/demo-prelaunch-wa.config";
import demoFree from "../../config/demos/demo-free.config";

describe("v1.6 preRegistration.showWhatsapp", () => {
  it("defaults to false — existing pre-registration configs keep the v1.4 behaviour", () => {
    expect(resolveConfig(demoPrelaunch).registration.preRegistration?.showWhatsapp).toBe(false);
  });
  it("is opt-in per client", () => {
    const cfg = resolveConfig(demoPrelaunchWa);
    expect(cfg.registration.preRegistration).toMatchObject({ enabled: true, showWhatsapp: true });
    expect(cfg.registration.mode).toBe("free");
  });
  it("configs without pre-registration are unaffected", () => {
    expect(resolveConfig(demoFree).registration.preRegistration).toBeNull();
  });
});
