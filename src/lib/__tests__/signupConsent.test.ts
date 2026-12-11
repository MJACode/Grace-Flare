import { describe, expect, it } from "vitest";
import { isSignupConsentExemptPath } from "../signupConsent";

describe("isSignupConsentExemptPath", () => {
  it("exempts public routes regardless of case or trailing slash", () => {
    expect(isSignupConsentExemptPath("/privacy")).toBe(true);
    expect(isSignupConsentExemptPath("/Privacy/")).toBe(true);
    expect(isSignupConsentExemptPath("/Invite/AbC123")).toBe(true);
    expect(isSignupConsentExemptPath("/gift/tok")).toBe(true);
  });

  it("gates app routes", () => {
    expect(isSignupConsentExemptPath("/")).toBe(false);
    expect(isSignupConsentExemptPath("/dashboard")).toBe(false);
    expect(isSignupConsentExemptPath("/Dashboard/sleep")).toBe(false);
  });
});
